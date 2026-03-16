# IoT Demo — Monitoreo de Humo y Control Remoto de LED

Sistema IoT end-to-end que lee un sensor de humo MQ-2 conectado a un Arduino, procesa los datos en una Raspberry Pi, los transmite a la nube vía MQTT, los persiste en MongoDB Atlas y los visualiza en un dashboard web en tiempo real.

---

## Arquitectura general

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        CAPA DE APLICACIÓN                              │
│                                                                         │
│   ┌─────────────────────────────────────────────────────────────────┐   │
│   │  Dashboard Web (Next.js)              Alojado en AWS S3         │   │
│   │  - Monitoreo en vivo vía MQTT WebSocket                         │   │
│   │  - Históricos vía REST API                                      │   │
│   │  - Control remoto del LED                                       │   │
│   └──────────────┬──────────────────────────┬───────────────────────┘   │
│                  │ ws://EC2:9001            │ http://EC2:8000           │
├──────────────────┼──────────────────────────┼───────────────────────────┤
│                  │    CAPA DE NUBE          │                           │
│                  │                          │                           │
│   ┌──────────────▼──────────────────────────▼───────────────────┐      │
│   │  AWS EC2                                                     │      │
│   │  ┌──────────────────┐    ┌──────────────────────────────┐   │      │
│   │  │  Mosquitto MQTT   │    │  Backend (Fastify + TS)      │   │      │
│   │  │  :1883 (MQTT)     │◄──►│  :8000 (REST API)            │   │      │
│   │  │  :9001 (WebSocket)│    │  - Ingesta MQTT → MongoDB    │   │      │
│   │  └──────────────────┘    │  - API históricos             │   │      │
│   │                           │  - API control LED            │   │      │
│   │                           └──────────┬───────────────────┘   │      │
│   └──────────────▲───────────────────────┼──────────────────────┘      │
│                  │                        │                             │
│                  │           ┌────────────▼────────────────────┐        │
│                  │           │  MongoDB Atlas (cloud externo)  │        │
│                  │           │  Cluster en mongodb.net          │        │
│                  │           │  Colección: readings             │        │
│                  │           └─────────────────────────────────┘        │
│                  │ mqtt://EC2:1883                                      │
├──────────────────┼─────────────────────────────────────────────────────┤
│                  │    CAPA DE COMUNICACIÓN                              │
│                  │    Protocolo: MQTT v3.1.1                            │
│                  │    Tópicos:                                          │
│                  │      iot/demo/sensores (telemetría, QoS 0)          │
│                  │      iot/demo/control  (comandos, QoS 1)            │
│                  │                                                      │
├──────────────────┼─────────────────────────────────────────────────────┤
│                  │    CAPA DE SOFTWARE (Edge)                           │
│   ┌──────────────┴──────────────────────────────────────────────┐      │
│   │  Raspberry Pi — Servicio Edge (Python)                       │      │
│   │  - Lee serial del Arduino                                    │      │
│   │  - Valida y limpia datos (lógica edge)                       │      │
│   │  - Publica telemetría a MQTT                                 │      │
│   │  - Recibe comandos de MQTT → los envía por serial            │      │
│   └──────────────┬──────────────────────────────────────────────┘      │
│                  │ Serial USB (115200 baud)                             │
├──────────────────┼─────────────────────────────────────────────────────┤
│                  │    CAPA DE HARDWARE                                  │
│   ┌──────────────┴──────────────────────────────────────────────┐      │
│   │  Arduino UNO                                                 │      │
│   │  - Sensor de humo MQ-2 en pin A0                            │      │
│   │  - LED en pin digital 8                                      │      │
│   │  - Envía telemetría JSON cada 1s                             │      │
│   │  - Recibe comandos: LED:1, LED:0, STATE?                    │      │
│   └─────────────────────────────────────────────────────────────┘      │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Mapeo a las 5 capas IoT

### 1. Capa de Hardware (Percepción)

**Dispositivo:** Arduino UNO  
**Conexiones físicas:**
- Sensor de humo MQ-2 → pin analógico A0
- LED → pin digital 8 (con resistencia de 220Ω a GND)
- USB tipo B → conectado a la Raspberry Pi

**Sensores y actuadores:**

El MQ-2 es un sensor analógico. El Arduino lo lee con `analogRead()` que devuelve un entero entre 0 y 1023 (resolución del ADC de 10 bits del Arduino). No estamos convirtiendo a PPM ni calibrando — el valor crudo es suficiente para la demo.

El Arduino ejecuta un loop que lee el sensor cada segundo y envía una línea JSON por serial:

```cpp
const unsigned long TELEMETRY_INTERVAL_MS = 1000;

void sendTelemetry() {
  int smokeValue = analogRead(SMOKE_PIN);
  Serial.print("{\"smoke\":");
  Serial.print(smokeValue);
  Serial.print(",\"led\":");
  Serial.print(ledState ? 1 : 0);
  Serial.println("}");
}
```

Cada `Serial.println()` agrega un `\n` al final. Esto es importante porque el servicio edge lee línea por línea — el `\n` es el delimitador que indica "mensaje completo".

**Protocolo serial de comandos:**

El Arduino escucha por serial y procesa comandos cuando recibe `\n`:

```cpp
void processCommand(const char* cmd) {
  if (strcmp(cmd, "LED:1") == 0) {
    setLed(true);
    Serial.println("ACK:LED:1");    // confirma ejecución
  }
  else if (strcmp(cmd, "LED:0") == 0) {
    setLed(false);
    Serial.println("ACK:LED:0");
  }
  else if (strcmp(cmd, "STATE?") == 0) {
    sendTelemetry();                 // responde con telemetría inmediata
  }
  else {
    Serial.println("ERR:UNKNOWN_COMMAND");
  }
}
```

El protocolo es inventado por nosotros, texto plano, un comando por línea. La respuesta siempre empieza con `ACK:` (éxito) o `ERR:` (error). Esto permite al servicio edge distinguir entre telemetría (JSON) y confirmaciones (ACK/ERR) por prefijo.

**Configuración serial:** 115200 baud, 8N1 (8 data bits, no parity, 1 stop bit — el default de `Serial.begin()`).

**¿Por qué 115200?** Es la velocidad estándar más alta que es estable en Arduino UNO. Velocidades menores (9600) funcionan pero agregan latencia innecesaria. A 9600 baud, transmitir 30 bytes toma ~31ms. A 115200, toma ~2.6ms.

---

### 2. Capa de Software (Edge / Preprocesamiento)

**Dispositivo:** Raspberry Pi (cualquier modelo con USB y WiFi/Ethernet)  
**Servicio:** `main.py` + `serial_handler.py` + `mqtt_handler.py`  
**Dependencias:** `pyserial`, `paho-mqtt` (solo 2 paquetes)

La Raspberry actúa como gateway edge. Toda la lógica de limpieza y validación de datos vive aquí, no en el backend. Esta separación es intencional: el backend recibe datos limpios y solo los almacena. Si el Arduino envía basura por ruido en el cable, esa basura nunca llega a la base de datos.

#### Identificar el puerto serial

Cuando se conecta un Arduino por USB a la Raspberry, Linux crea un dispositivo en `/dev/`. Para encontrar cuál es:

```bash
ls /dev/tty* | grep -E "USB|ACM"
```

Típicamente aparece como:
- `/dev/ttyUSB0` — si el Arduino usa chip CH340 (clones)
- `/dev/ttyACM0` — si el Arduino usa chip ATmega16U2 (originales)

Si no aparece nada, verificar que el cable USB sea de datos (no solo de carga) y que el Arduino esté encendido.

Para confirmar que se están recibiendo datos antes de correr el servicio:

```bash
cat /dev/ttyUSB0
```

Debería verse el JSON del Arduino imprimiéndose cada segundo. Ctrl+C para salir.

**Permisos:** si `cat` da "Permission denied", agregar el usuario al grupo `dialout`:

```bash
sudo usermod -aG dialout $USER
```

Cerrar sesión y volver a entrar para que tome efecto.

Este valor es el que va en el `.env`:

```env
SERIAL_PORT=/dev/ttyUSB0
SERIAL_BAUD=115200
```

#### Lectura y validación serial

El `SerialHandler` abre el puerto serial con `pyserial` y lee líneas en un hilo separado:

```python
self._conn = serial.Serial(self._port_name, self._baud, timeout=2)
time.sleep(2)                    # espera al reset del Arduino
self._conn.reset_input_buffer()  # descarta basura acumulada
```

**¿Por qué `time.sleep(2)` después de abrir?** El Arduino UNO se resetea automáticamente cuando se abre una conexión serial. Esto es por diseño del hardware — el DTR (Data Terminal Ready) del USB trigger un reset del microcontrolador. Hay que esperar ~2 segundos a que el Arduino termine su `setup()` antes de leer, sino se capturan bytes basura del bootloader.

**¿Por qué `reset_input_buffer()`?** Mientras el Arduino se reseteaba, pudo haber enviado datos parciales. Este flush limpia el buffer para empezar con datos frescos.

Cada línea leída pasa por validación:

```python
def _parse_telemetry(self, line: str):
    try:
        data = json.loads(line)
    except json.JSONDecodeError:
        log.warning(f"Bad JSON from serial: {line!r}")
        return    # línea corrupta → descartada

    if not isinstance(data, dict):
        log.warning(f"Not a dict: {line!r}")
        return
    if "smoke" not in data or "led" not in data:
        log.warning(f"Missing fields: {line!r}")
        return
    if not isinstance(data["smoke"], (int, float)):
        log.warning(f"Bad smoke value: {data['smoke']}")
        return
    if data["led"] not in (0, 1):
        log.warning(f"Bad led value: {data['led']}")
        return

    if self._on_telemetry:
        self._on_telemetry({"smoke": data["smoke"], "led": data["led"]})
```

Solo los mensajes que pasan todas las validaciones se publican a MQTT. Esto incluye: que sea JSON parseable, que sea un objeto (no un array ni un string), que tenga los campos `smoke` y `led`, que `smoke` sea numérico y que `led` sea 0 o 1.

Además, el handler distingue entre tipos de línea por prefijo:

```python
if line.startswith("ACK:"):
    log.info(f"Arduino ACK: {line}")     # confirmación de comando
elif line.startswith("ERR:"):
    log.warning(f"Arduino error: {line}") # error del Arduino
else:
    self._parse_telemetry(line)           # telemetría JSON
```

#### Conexión MQTT y publicación

El `MqttHandler` usa `paho-mqtt` v2 con la API de callbacks:

```python
self._client = mqtt.Client(
    callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
    client_id="rpi-edge",
)
```

**`callback_api_version=VERSION2`** — `paho-mqtt` 2.x cambió la firma de los callbacks. Sin este parámetro, se usan callbacks legacy que tienen argumentos diferentes y generan warnings.

**`client_id="rpi-edge"`** — identifica esta conexión en el broker. Si dos clientes se conectan con el mismo ID, el broker desconecta al primero. En producción con múltiples Raspberrys, cada una necesitaría un ID único.

La conexión usa `connect_async` + `loop_start` para no bloquear:

```python
def start(self):
    self._client.connect_async(self._host, self._port)
    self._client.loop_start()  # lanza hilo de red interno de paho
```

**¿Por qué `connect_async` y no `connect`?** `connect` bloquea hasta conectar (o timeout). `connect_async` retorna inmediatamente y conecta en background. Si el broker no está disponible al arrancar, el servicio no se cuelga — simplemente reintenta según `reconnect_delay_set`.

La publicación de telemetría usa QoS 0:

```python
def publish(self, payload: dict) -> bool:
    msg = json.dumps(payload)
    result = self._client.publish(self._topic_sensors, msg, qos=0)
    return result.rc == mqtt.MQTT_ERR_SUCCESS
```

La suscripción al tópico de control usa QoS 1:

```python
def _on_connect(self, client, userdata, flags, rc, properties=None):
    if rc == 0:
        self._connected = True
        client.subscribe(self._topic_control, qos=1)
```

**¿Por qué suscribirse dentro de `on_connect` y no en `start()`?** Si la conexión se cae y paho reconecta automáticamente, `on_connect` se vuelve a ejecutar. Al suscribirse ahí, se garantiza que la suscripción se renueva después de cada reconexión. Si estuviera en `start()`, una reconexión perdería la suscripción.

#### Recepción de comandos y traducción a serial

Cuando llega un mensaje al tópico de control, se valida y se traduce al protocolo serial del Arduino:

```python
# En mqtt_handler.py — validación del comando
def _on_message(self, client, userdata, msg):
    data = json.loads(msg.payload.decode())

    if not isinstance(data, dict) or "led" not in data or data["led"] not in (0, 1):
        log.warning(f"Invalid command payload: {msg.payload}")
        return    # comando inválido → descartado, nunca llega al Arduino

    if self._on_command:
        self._on_command(data)

# En main.py — traducción MQTT → serial
def on_command(data: dict):
    cmd = f"LED:{data['led']}"       # {"led": 1}  →  "LED:1"
    ser.send(cmd)                     # envía "LED:1\n" por serial al Arduino
```

#### Throttling de telemetría

El main loop controla la frecuencia de publicación:

```python
while running:
    time.sleep(PUBLISH_INTERVAL)     # espera N segundos (configurable)
    with reading_lock:
        payload = latest_reading     # toma la lectura más reciente
    if payload and mq.is_connected:
        mq.publish(payload)
```

El Arduino envía cada 1 segundo, pero la Raspberry publica a MQTT cada `PUBLISH_INTERVAL` segundos (default: 2). Siempre envía la última lectura disponible, no acumula un buffer. Esto reduce tráfico de red a la mitad sin perder información relevante.

#### Tolerancia a fallos

**Serial desconectado:**

```python
def _open(self):
    while self._running:
        try:
            self._conn = serial.Serial(self._port_name, self._baud, timeout=2)
            return
        except serial.SerialException as e:
            log.error(f"Serial open failed: {e} — retrying in 5s")
            time.sleep(5)   # reintenta cada 5 segundos
```

Si se desconecta el cable USB o el Arduino se apaga, el handler cierra el puerto y entra en loop de reconexión. Cuando se reconecta, retoma la lectura sin necesidad de reiniciar el servicio.

**MQTT caído:** paho-mqtt reconecta automáticamente (configurado por `reconnect_delay_set`). Mientras está desconectado, `is_connected` devuelve `False` y el main loop simplemente no publica. No se acumula nada en memoria.

#### Configuración completa (.env)

```env
SERIAL_PORT=/dev/ttyUSB0       # resultado de ls /dev/tty* | grep -E "USB|ACM"
SERIAL_BAUD=115200             # debe coincidir con Serial.begin() del Arduino
MQTT_HOST=3.136.20.36          # IP pública de la EC2 (sin http://)
MQTT_PORT=1883                 # puerto MQTT nativo del broker
MQTT_TOPIC_SENSORS=iot/demo/sensores
MQTT_TOPIC_CONTROL=iot/demo/control
PUBLISH_INTERVAL=2             # cada cuántos segundos publicar a MQTT
LOG_LEVEL=INFO                 # DEBUG muestra cada lectura individual
```

**Nota importante sobre `MQTT_HOST`:** solo la IP o hostname, sin protocolo. MQTT no es HTTP — paho construye la conexión TCP directamente. Poner `http://` causa un error de resolución DNS silencioso.

---

### 3. Capa de Comunicación (Red)

**Protocolo:** MQTT v3.1.1  
**Broker:** Eclipse Mosquitto 2  
**Ubicación:** AWS EC2, contenedor Docker

MQTT (Message Queuing Telemetry Transport) es un protocolo de mensajería pub/sub diseñado para IoT. Se eligió por tres razones: bajo overhead de red (~2 bytes de header vs ~700+ bytes de HTTP con headers), modelo pub/sub que permite múltiples consumidores sin acoplamiento, y soporte nativo para niveles de calidad de servicio (QoS).

#### Modelo pub/sub

No hay conexión directa entre productores y consumidores. Todos se conectan al broker (Mosquitto) y publican o se suscriben a tópicos. Un tópico es un string jerárquico que actúa como canal:

```
iot/demo/sensores    ← la Raspberry publica aquí
                     ← el backend está suscrito aquí
                     ← el dashboard está suscrito aquí (por WebSocket)

iot/demo/control     ← el backend publica aquí
                     ← la Raspberry está suscrito aquí
```

Cuando la Raspberry publica en `iot/demo/sensores`, el broker reenvía el mensaje a todos los suscriptores de ese tópico. El publicador no sabe cuántos suscriptores hay ni quiénes son.

#### Tópicos y QoS

| Tópico | Dirección | QoS | Payload ejemplo | Justificación |
|---|---|---|---|---|
| `iot/demo/sensores` | Raspberry → Backend, Dashboard | 0 | `{"smoke": 325, "led": 1}` | Telemetría continua, perder un dato no importa |
| `iot/demo/control` | Backend → Raspberry | 1 | `{"led": 1}` | Comando que debe llegar |

**QoS 0 (at most once):** el mensaje se envía una vez sin confirmación. Si se pierde, no se reintenta. Adecuado para telemetría porque llega otro dato en 2 segundos.

**QoS 1 (at least once):** el broker confirma recepción con un PUBACK. Si el publicador no recibe PUBACK, reenvía el mensaje. Garantiza que el comando llegue al menos una vez. El trade-off es que un comando podría llegar duplicado, pero enviar `LED:1` dos veces tiene el mismo efecto que enviarlo una vez (es idempotente).

**QoS 2 (exactly once)** existe pero no lo usamos — agrega un handshake de 4 pasos que no justifica el overhead para esta aplicación.

#### Configuración de Mosquitto

```
listener 1883 0.0.0.0
allow_anonymous true

listener 9001
protocol websockets
allow_anonymous true
```

**Línea 1: `listener 1883 0.0.0.0`** — escucha conexiones MQTT nativas en el puerto 1883, en todas las interfaces de red. El `0.0.0.0` es crítico: sin él, Mosquitto 2.x solo escucha en `localhost` por defecto y la Raspberry no podría conectarse desde fuera de la EC2.

**Línea 2: `allow_anonymous true`** — permite conexiones sin usuario/contraseña. En producción se configuraría autenticación, pero para la demo simplifica el setup.

**Línea 3–5: segundo listener en puerto 9001 con WebSocket** — los navegadores web no pueden abrir conexiones TCP crudas (que es lo que usa MQTT nativo en 1883). WebSocket es un protocolo que sí soportan los navegadores y que permite comunicación bidireccional persistente. Mosquitto encapsula MQTT dentro de WebSocket en este puerto, permitiendo que el dashboard se suscriba al mismo tópico que el backend, pero por una vía compatible con el navegador.

**¿Por qué dos puertos y no solo WebSocket?** WebSocket agrega overhead (HTTP upgrade handshake, framing). Para la Raspberry y el backend que corren en servidores, MQTT nativo en 1883 es más eficiente. WebSocket en 9001 es solo para el navegador que no tiene otra opción.

#### Security Group de la EC2

Puertos que deben estar abiertos en el Security Group de la instancia:

| Puerto | Protocolo | Origen | Uso |
|---|---|---|---|
| 1883 | TCP | IP de la Raspberry (o 0.0.0.0/0 para demo) | MQTT nativo |
| 9001 | TCP | 0.0.0.0/0 | MQTT sobre WebSocket (dashboard) |
| 8000 | TCP | 0.0.0.0/0 | API REST del backend |
| 22 | TCP | Tu IP | SSH para administración |

En producción se restringirían los orígenes, pero para la demo `0.0.0.0/0` permite acceso desde cualquier red.

---

### 4. Capa de Nube (Almacenamiento y Procesamiento)

Esta capa involucra tres servicios en dos ubicaciones:

| Servicio | Ubicación | Tecnología |
|---|---|---|
| Mosquitto broker | EC2 (contenedor Docker) | Eclipse Mosquitto 2 |
| Backend API | EC2 (contenedor Docker) | Fastify + TypeScript |
| Base de datos | MongoDB Atlas (cloud separado) | MongoDB 7+ |

#### EC2 — Docker Compose

Mosquitto y el backend corren juntos en la EC2, orquestados con Docker Compose:

```yaml
services:
  mosquitto:
    image: eclipse-mosquitto:2
    container_name: iot-mosquitto
    ports:
      - "1883:1883"
      - "9001:9001"
    volumes:
      - ./mosquitto/mosquitto.conf:/mosquitto/config/mosquitto.conf
    restart: unless-stopped

  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: iot-backend
    ports:
      - "8000:8000"
    env_file:
      - ./backend/.env
    depends_on:
      - mosquitto
    restart: unless-stopped
```

**`depends_on: mosquitto`** — Docker levanta Mosquitto antes que el backend. Esto es importante porque el backend intenta conectarse al broker al arrancar. Sin embargo, `depends_on` solo espera a que el contenedor inicie, no a que el servicio esté listo. El backend tiene reintentos de conexión MQTT internos por si el broker tarda unos segundos más.

**`restart: unless-stopped`** — si el contenedor se cae (error, OOM), Docker lo reinicia automáticamente. Solo se detiene si se hace `docker compose stop` manualmente.

**¿Por qué el backend se comunica con Mosquitto por `mosquitto` como hostname en vez de `localhost`?**

```env
# .env del backend en EC2
MQTT_HOST=mosquitto
```

Dentro de Docker Compose, cada servicio obtiene un hostname DNS igual a su nombre en el YAML. El backend resuelve `mosquitto` a la IP interna del contenedor del broker. No se usa `localhost` porque cada contenedor tiene su propio `localhost` aislado.

#### MongoDB Atlas (cloud separado)

MongoDB Atlas es un servicio managed de MongoDB que corre en su propia infraestructura cloud, **no dentro de la EC2**. Se eligió por tres razones: tier gratis (M0) suficiente para la demo, zero ops (no hay que instalar ni mantener MongoDB), y connection string estándar compatible con el driver de Node.js.

**Configuración:**
1. Crear cuenta en [mongodb.com/atlas](https://www.mongodb.com/atlas)
2. Crear un cluster M0 (gratis) en la región más cercana a la EC2
3. En **Network Access**, agregar la IP pública de la EC2 (o `0.0.0.0/0` para demo)
4. En **Database Access**, crear un usuario con permisos readWrite
5. Copiar el connection string

El connection string tiene esta forma:

```
mongodb+srv://usuario:password@cluster0.xxxxx.mongodb.net
```

Este string va en el `.env` del backend:

```env
MONGODB_URI=mongodb+srv://usuario:password@cluster0.xxxxx.mongodb.net
MONGODB_DB=iot_demo
MONGODB_COLLECTION_READINGS=readings
```

**`mongodb+srv://`** — el prefijo `+srv` usa DNS SRV records para descubrir los nodos del cluster automáticamente. Es el formato estándar de Atlas.

**Modelo de datos.** Colección `readings`, un documento por lectura:

```json
{
  "_id": "ObjectId(...)",
  "smoke": 325,
  "led": 1,
  "received_at": "2026-03-13T22:00:00.000Z",
  "topic": "iot/demo/sensores"
}
```

Se crea un índice descendente en `received_at` al arrancar el backend:

```typescript
await readings.createIndex({ received_at: -1 });
```

Este índice permite que las consultas por rango de fecha (`from`, `to`) y ordenadas por fecha reciente sean eficientes. Sin el índice, MongoDB haría un collection scan completo en cada query.

#### Backend — Detalle técnico

**Stack:** Fastify + TypeScript, corriendo en Node.js 22 (Alpine Docker image).

**¿Por qué Fastify y no Express?** Fastify es más rápido (benchmarks muestran ~2x throughput), tiene validación de schemas integrada, logging estructurado con pino incluido, y soporte nativo de TypeScript. Para un servicio que recibe mensajes MQTT a alta frecuencia y sirve APIs REST, el performance importa.

**Ingesta MQTT.** El backend se suscribe a `iot/demo/sensores` y guarda cada mensaje:

```typescript
// src/mqtt/client.ts
client.on("message", async (topic, payload) => {
  try {
    const raw = JSON.parse(payload.toString());
    const parsed = sensorPayloadSchema.safeParse(raw);

    if (!parsed.success) {
      logger.warn("MQTT payload validation failed", {
        topic,
        issues: parsed.error.issues,
      });
      return;  // dato inválido → no se guarda
    }

    await insertReading({
      smoke: parsed.data.smoke,
      led: parsed.data.led,
      received_at: new Date(),
      topic,
    });
  } catch (err) {
    logger.error("MQTT message processing error", { error: String(err) });
  }
});
```

La validación usa Zod (librería de schemas para TypeScript):

```typescript
// src/schemas/index.ts
export const sensorPayloadSchema = z.object({
  smoke: z.number(),
  led: z.number().int().min(0).max(1),
});
```

**¿Si el edge ya validó, por qué validar otra vez?** Defensa en profundidad. El tópico MQTT es público (cualquiera podría publicar basura si conoce la IP y el tópico). El backend se protege sin depender de que el publicador sea confiable.

**API de históricos:**

```typescript
// src/routes/history.ts
app.get("/api/history", async (req, reply) => {
  const parsed = historyQuerySchema.safeParse(req.query);
  if (!parsed.success) return reply.status(400).send({ error: "Invalid query" });

  const readings = await queryReadings(parsed.data);
  return reply.send(readings);
});
```

Consulta MongoDB con filtros opcionales:

```typescript
// src/db/mongo.ts
export async function queryReadings(opts: {
  limit: number;
  from?: string;
  to?: string;
}): Promise<ReadingDocument[]> {
  const filter: Filter<ReadingDocument> = {};

  if (opts.from || opts.to) {
    filter.received_at = {};
    if (opts.from) filter.received_at.$gte = new Date(opts.from);
    if (opts.to) filter.received_at.$lte = new Date(opts.to);
  }

  return readings
    .find(filter)
    .sort({ received_at: -1 })   // más recientes primero
    .limit(opts.limit)
    .toArray();
}
```

**Endpoints:**

```
GET  /health                                        → {"status":"ok"}
GET  /api/history                                   → últimas 100 lecturas
GET  /api/history?limit=50                          → últimas 50
GET  /api/history?from=2026-03-13T00:00:00Z         → desde esa fecha
GET  /api/history?from=...&to=...&limit=200         → rango + límite
POST /api/led  {"state":1}                          → publica MQTT QoS 1
```

**API de control remoto con QoS 1:**

```typescript
// src/mqtt/client.ts
export function publishControl(payload: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    client.publish(
      env.MQTT_TOPIC_CONTROL,
      JSON.stringify(payload),
      { qos: 1 },           // garantiza entrega al broker
      (err) => {
        if (err) reject(err);
        else resolve();
      },
    );
  });
}
```

La función retorna una Promise que se resuelve cuando el broker confirma recepción (PUBACK). Si el broker no confirma, la Promise se rechaza y la API responde con 502.

```typescript
// src/routes/led.ts
app.post("/api/led", async (req, reply) => {
  const parsed = ledCommandSchema.safeParse(req.body);
  if (!parsed.success) return reply.status(400).send({ error: "Invalid body" });

  try {
    await publishControl({ led: parsed.data.state });
    return reply.send({
      message: "Command published",
      requested_state: parsed.data.state,
    });
  } catch {
    return reply.status(502).send({
      error: "Failed to publish command to MQTT broker",
    });
  }
});
```

La respuesta dice "Command published", no "LED changed". El backend confirma que el mensaje llegó al broker, pero no sabe si la Raspberry lo recibió ni si el Arduino ya cambió el LED. La confirmación visual llega cuando la siguiente telemetría refleja `"led": 1`.

**CORS:**

```typescript
await app.register(cors, {
  origin: env.CORS_ORIGINS.split(",").map((o) => o.trim()),
});
```

El navegador bloquea requests a dominios diferentes al de la página (Same-Origin Policy). Como el dashboard vive en S3 (`http://bucket.s3-website-...`) y el backend en la EC2 (`http://EC2:8000`), son orígenes distintos. CORS le dice al navegador "sí, está bien que esta página me haga requests".

```env
CORS_ORIGINS=http://iot-dashboard.s3-website-us-east-2.amazonaws.com
```

**Configuración completa del backend (.env en EC2):**

```env
APP_PORT=8000

# MQTT — "mosquitto" es el hostname DNS del contenedor en docker-compose
MQTT_HOST=mosquitto
MQTT_PORT=1883
MQTT_TOPIC_SENSORS=iot/demo/sensores
MQTT_TOPIC_CONTROL=iot/demo/control

# MongoDB Atlas — cluster externo, no está en la EC2
MONGODB_URI=mongodb+srv://usuario:password@cluster0.xxxxx.mongodb.net
MONGODB_DB=iot_demo
MONGODB_COLLECTION_READINGS=readings

# CORS — URL del S3 donde vive el dashboard
CORS_ORIGINS=http://iot-dashboard.s3-website-us-east-2.amazonaws.com
```

#### Dockerfile del backend

```dockerfile
# Stage 1: compilar TypeScript
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Stage 2: imagen de producción (sin devDependencies)
FROM node:22-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev            # solo dependencias de producción
COPY --from=build /app/dist ./dist
EXPOSE 8000
CMD ["node", "dist/index.js"]
```

**Multi-stage build** — la primera etapa instala todo (incluyendo TypeScript compiler) y compila. La segunda etapa solo copia el JavaScript compilado y las dependencias de producción. Resultado: imagen más pequeña y sin herramientas de desarrollo.

---

### 5. Capa de Aplicación (Interfaz de usuario)

**Framework:** Next.js 15 (React 19)  
**Hosting:** AWS S3 (static export)

El dashboard es una Single Page Application exportada como archivos estáticos. Next.js compila todo a HTML + CSS + JS que S3 sirve directamente, sin necesidad de un servidor Node.js.

**Configuración para export estático en `next.config.ts`:**

```typescript
const nextConfig: NextConfig = {
  output: "export",           // genera carpeta out/ con archivos estáticos
  images: { unoptimized: true }, // S3 no puede optimizar imágenes server-side
};
```

#### Conexión MQTT desde el navegador

El dashboard se conecta directamente al broker Mosquitto por WebSocket, sin pasar por el backend:

```typescript
// lib/mqtt.ts
const client = mqtt.connect("ws://EC2-IP:9001/mqtt", {
  clientId: `dashboard-${Math.random().toString(36).slice(2, 8)}`,
  reconnectPeriod: 5000,
});

client.on("connect", () => {
  client.subscribe("iot/demo/sensores");
});

client.on("message", (_topic, payload) => {
  const data = JSON.parse(payload.toString());
  // data = { smoke: 325, led: 1 }
});
```

**`ws://EC2-IP:9001/mqtt`** — la URL del WebSocket. El `/mqtt` al final es requerido por la convención MQTT-over-WebSocket. El puerto 9001 es el listener WebSocket de Mosquitto que configuramos antes.

**`clientId` aleatorio** — cada pestaña del navegador necesita un ID único. Si dos pestañas usan el mismo ID, el broker desconecta la primera.

**¿Por qué conectarse directo al broker y no recibir datos del backend por REST?** Con REST, el dashboard tendría que hacer polling (pedir datos cada N segundos). Con la suscripción MQTT, el broker empuja cada dato al instante. Es verdadero tiempo real con latencia mínima.

#### Consumo de la API REST para históricos

```typescript
// lib/api.ts
const API = process.env.NEXT_PUBLIC_API_URL;   // http://EC2:8000

export async function fetchHistory(params?: {
  limit?: number;
  from?: string;
  to?: string;
}): Promise<Reading[]> {
  const query = new URLSearchParams();
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.from) query.set("from", params.from);
  if (params?.to) query.set("to", params.to);

  const res = await fetch(`${API}/api/history?${query}`);
  return res.json();
}
```

#### Control del LED

```typescript
// lib/api.ts
export async function sendLedCommand(state: 0 | 1) {
  const res = await fetch(`${API}/api/led`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state }),
  });
  return res.json();
}
```

**Variables de entorno del frontend (`.env.local`):**

```env
NEXT_PUBLIC_API_URL=http://3.136.20.36:8000
NEXT_PUBLIC_MQTT_WS_URL=ws://3.136.20.36:9001/mqtt
NEXT_PUBLIC_MQTT_TOPIC_SENSORS=iot/demo/sensores
```

**`NEXT_PUBLIC_`** — en Next.js, solo las variables con este prefijo se incluyen en el bundle del cliente. Variables sin el prefijo solo están disponibles server-side. Como este es un export estático (sin servidor), todas las variables deben ser `NEXT_PUBLIC_`.

**Importante:** estas variables se inyectan en build time, no en runtime. Si cambia la IP de la EC2, hay que hacer `npm run build` de nuevo y volver a subir a S3.

#### Hosting en S3

S3 (Simple Storage Service) sirve archivos estáticos. No ejecuta código. Configuración:

1. Bucket con **Static website hosting** habilitado
2. **Block public access** deshabilitado
3. Bucket policy que permite lectura pública:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicRead",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::nombre-del-bucket/*"
    }
  ]
}
```

La URL del sitio tiene la forma:

```
http://nombre-del-bucket.s3-website-us-east-2.amazonaws.com
```

Los archivos subidos son el contenido de la carpeta `out/` generada por `npm run build`, respetando la estructura de carpetas (especialmente `_next/static/...`).

---

## Flujos de datos

### Telemetría (sensor → pantalla)

```
Arduino          Raspberry Pi         Mosquitto         Backend          Dashboard
  │                  │                    │                │                 │
  │── JSON serial ──►│                    │                │                 │
  │ {"smoke":325,    │                    │                │                 │
  │  "led":1}\n      │── valida ──►ok     │                │                 │
  │                  │                    │                │                 │
  │                  │── MQTT publish ───►│                │                 │
  │                  │ iot/demo/sensores  │                │                 │
  │                  │ QoS 0             │                │                 │
  │                  │                    │── deliver ────►│                 │
  │                  │                    │  (TCP :1883)  │── insert ──► MongoDB Atlas
  │                  │                    │                │                 │
  │                  │                    │── deliver ─────────────────────►│
  │                  │                    │  (WS :9001)   │       Gráfica en vivo
```

### Comando remoto (dashboard → LED)

```
Dashboard        Backend          Mosquitto        Raspberry Pi        Arduino
  │                │                  │                  │                │
  │── POST /led ──►│                  │                  │                │
  │ {"state":1}    │                  │                  │                │
  │  (HTTP :8000)  │── MQTT publish ─►│                  │                │
  │                │ iot/demo/control │                  │                │
  │                │ QoS 1           │                  │                │
  │                │                  │── PUBACK ───────►│ (broker confirma)
  │◄── 200 OK ────│                  │                  │                │
  │ "Command       │                  │── deliver ──────►│                │
  │  published"    │                  │  QoS 1 (:1883)  │                │
  │                │                  │                  │── Serial TX ──►│
  │                │                  │                  │  "LED:1\n"    │
  │                │                  │                  │                │
  │                │                  │                  │◄─ "ACK:LED:1" │
  │                │                  │                  │                │
  │              (la siguiente telemetría muestra led:1 en el dashboard) │
```

---

## Estructura del repositorio

```
iot-demo/
├── arduino/
│   └── demo_iot.ino              # Firmware del Arduino
│
├── edge/
│   ├── main.py                   # Servicio edge completo (Raspberry Pi)
│   ├── serial_handler.py         # Lectura/escritura serial + validación
│   ├── mqtt_handler.py           # Cliente MQTT (pub QoS 0 + sub QoS 1)
│   ├── requirements.txt          # pyserial, paho-mqtt
│   └── .env.example
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.ts            # Variables de entorno validadas (zod)
│   │   │   └── logger.ts         # Logger JSON estructurado
│   │   ├── db/
│   │   │   └── mongo.ts          # Conexión MongoDB Atlas + queries
│   │   ├── mqtt/
│   │   │   └── client.ts         # Suscripción sensores + publicación control
│   │   ├── routes/
│   │   │   ├── health.ts         # GET /health
│   │   │   ├── history.ts        # GET /api/history
│   │   │   └── led.ts            # POST /api/led
│   │   ├── schemas/
│   │   │   └── index.ts          # Schemas zod (sensor, led, history query)
│   │   └── index.ts              # Entry point + boot sequence + shutdown
│   ├── Dockerfile                # Multi-stage build (build → production)
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
│
├── frontend/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx              # Dashboard principal (client component)
│   ├── components/
│   │   ├── header.tsx            # Control LED + indicador MQTT
│   │   ├── live-monitor.tsx      # Cards + gráfica tiempo real (recharts)
│   │   └── history-panel.tsx     # Filtros + gráfica + tabla + export CSV
│   ├── lib/
│   │   ├── api.ts                # Funciones fetch para REST API
│   │   └── mqtt.ts               # React hook para suscripción MQTT/WS
│   ├── next.config.ts            # output: "export" para S3
│   └── .env.local                # URLs de EC2 (build time)
│
├── mosquitto/
│   └── mosquitto.conf            # 2 listeners: 1883 MQTT + 9001 WebSocket
│
└── docker-compose.yml            # Mosquitto + Backend para EC2
```

---

## Dónde corre cada cosa

| Componente | Dónde corre | Puerto | Protocolo | Conecta con |
|---|---|---|---|---|
| Arduino firmware | Arduino UNO | — | Serial USB 115200 | Raspberry Pi (USB) |
| Servicio edge | Raspberry Pi | — | Serial + MQTT | Arduino (USB) + EC2 (MQTT :1883) |
| Mosquitto broker | EC2 (Docker) | 1883, 9001 | MQTT, WebSocket | Todos los demás componentes |
| Backend API | EC2 (Docker) | 8000 | HTTP REST + MQTT | Mosquitto (interno) + MongoDB Atlas (internet) |
| MongoDB Atlas | MongoDB Cloud (externo) | 27017 (SRV) | MongoDB wire protocol | Backend (desde EC2) |
| Dashboard | AWS S3 (estático) | 80 | HTTP | EC2 :8000 (REST) + EC2 :9001 (WebSocket) |