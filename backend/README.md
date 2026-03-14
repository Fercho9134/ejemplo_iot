# IoT Backend

Backend para solución IoT. Se suscribe a un tópico MQTT para ingestar telemetría, persiste lecturas históricas en MongoDB Atlas y expone una API REST para consulta de históricos y control remoto de actuadores.

## Stack

| Herramienta       | Rol                          |
| ----------------- | ---------------------------- |
| TypeScript        | Lenguaje                     |
| Fastify           | HTTP server                  |
| mqtt.js           | Cliente MQTT                 |
| mongodb (driver)  | Persistencia en MongoDB Atlas|
| zod               | Validación de schemas        |
| Docker            | Contenerización              |

## Estructura del proyecto

```
iot-backend/
├── src/
│   ├── config/
│   │   ├── env.ts          # Variables de entorno validadas con zod
│   │   └── logger.ts       # Logger estructurado
│   ├── db/
│   │   └── mongo.ts        # Conexión y repositorio MongoDB
│   ├── mqtt/
│   │   └── client.ts       # Cliente MQTT (suscripción + publicación QoS 1)
│   ├── routes/
│   │   ├── health.ts       # GET /health
│   │   ├── history.ts      # GET /api/history
│   │   └── led.ts          # POST /api/led
│   ├── schemas/
│   │   └── index.ts        # Schemas zod y tipos
│   └── index.ts            # Entry point — boot sequence
├── mosquitto/
│   └── mosquitto.conf      # Config Mosquitto para dev local
├── .env.example
├── .gitignore
├── .dockerignore
├── docker-compose.yml
├── Dockerfile
├── package.json
└── tsconfig.json
```

## Requisitos previos

- Node.js >= 20
- npm
- Docker y Docker Compose (para ejecución contenerizada)
- Acceso a un cluster MongoDB Atlas (o MongoDB local)

---

## Configuración paso a paso

### 1. Clonar e instalar dependencias

```bash
git clone <tu-repo>
cd iot-backend
npm install
```

### 2. Configurar variables de entorno

```bash
cp .env.example .env
```

Editar `.env` con tus valores reales:

```env
APP_PORT=8000

MQTT_HOST=localhost
MQTT_PORT=1883
MQTT_TOPIC_SENSORS=iot/demo/sensores
MQTT_TOPIC_CONTROL=iot/demo/control

MONGODB_URI=mongodb+srv://usuario:password@cluster.mongodb.net
MONGODB_DB=iot_demo
MONGODB_COLLECTION_READINGS=readings

CORS_ORIGINS=http://localhost:5173
```

### 3. Ejecutar en desarrollo

```bash
npm run dev
```

Esto usa `tsx watch` para hot-reload automático.

### 4. Build de producción

```bash
npm run build
npm start
```

---

## Ejecución con Docker

### Solo el backend

```bash
docker build -t iot-backend .
docker run --env-file .env -p 8000:8000 iot-backend
```

### Backend + Mosquitto (docker-compose)

```bash
docker compose up --build
```

Esto levanta:
- **mosquitto** en el puerto `1883`
- **backend** en el puerto `8000`, conectado al broker interno

> Nota: dentro de docker-compose, `MQTT_HOST` se sobreescribe a `mosquitto` (nombre del servicio) automáticamente.

---

## Endpoints

### Health check

```
GET /health
```

Respuesta:
```json
{ "status": "ok" }
```

### Consultar históricos

```
GET /api/history
GET /api/history?limit=50
GET /api/history?from=2026-03-13T00:00:00Z&to=2026-03-13T23:59:59Z
```

Respuesta: array de lecturas ordenadas por fecha descendente.

### Control remoto del LED

```
POST /api/led
Content-Type: application/json

{ "state": 1 }
```

Respuesta:
```json
{
  "message": "Command published",
  "requested_state": 1
}
```

El comando se publica al tópico MQTT con **QoS 1** para garantizar que el broker lo reciba.

---

## Tópicos MQTT

| Dirección    | Tópico               | QoS |
| ------------ | -------------------- | --- |
| Suscripción  | `iot/demo/sensores`  | 0   |
| Publicación  | `iot/demo/control`   | 1   |

---

## Modelo de datos

### Colección `readings`

```json
{
  "_id": "...",
  "smoke": 325,
  "led": 1,
  "received_at": "2026-03-13T22:00:00.000Z",
  "topic": "iot/demo/sensores"
}
```

Se crea un índice descendente en `received_at` al arrancar.

---

## Flujo de datos

```
Arduino → (serial) → Raspberry Pi → (MQTT) → Backend → MongoDB
Frontend → POST /api/led → Backend → (MQTT QoS 1) → Raspberry Pi → Arduino
```
