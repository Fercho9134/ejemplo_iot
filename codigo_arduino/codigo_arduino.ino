/*
  Demo IoT
  - Lee sensor de humo
  - Controla un LED
  - Envía telemetría por Serial cada 1 segundo
  - Recibe comandos por Serial desde la Raspberry

  Protocolo serial:
  Entrada:
    LED:1\n   -> enciende LED
    LED:0\n   -> apaga LED
    STATE?\n  -> envía telemetría inmediatamente

  Salida:
    {"smoke":123,"led":1}
    ACK:LED:1
    ACK:LED:0
    ERR:UNKNOWN_COMMAND
*/

const byte SMOKE_PIN = A0;   // Pin analógico del sensor de humo
const byte LED_PIN   = 8;    // Pin para encender led

const unsigned long TELEMETRY_INTERVAL_MS = 1000;

// Estado actual del LED
bool ledState = false;

// Control de tiempo
unsigned long lastTelemetryMs = 0;

// Buffer para comandos seriales
char cmdBuffer[32];
byte cmdIndex = 0;

void setup() {
  pinMode(SMOKE_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);

  digitalWrite(LED_PIN, LOW);
  ledState = false;

  Serial.begin(115200);
}

void loop() {
  readSerialCommands();

  if (millis() - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = millis();
    sendTelemetry();
  }
}

/* =========================
   LECTURA Y ENVÍO DE DATOS
   ========================= */

void sendTelemetry() {
  int smokeValue = analogRead(SMOKE_PIN);

  // Formato simple para que la Raspberry lo procese fácil
  Serial.print("{\"smoke\":");
  Serial.print(smokeValue);
  Serial.print(",\"led\":");
  Serial.print(ledState ? 1 : 0);
  Serial.println("}");
}

/* =========================
   MANEJO DE COMANDOS SERIAL
   ========================= */

void readSerialCommands() {
  while (Serial.available() > 0) {
    char c = Serial.read();

    if (c == '\r') {
      continue; // ignorar CR
    }

    if (c == '\n') {
      cmdBuffer[cmdIndex] = '\0';
      processCommand(cmdBuffer);
      cmdIndex = 0;
      clearBuffer();
      continue;
    }

    if (cmdIndex < sizeof(cmdBuffer) - 1) {
      cmdBuffer[cmdIndex++] = c;
    } else {
      cmdIndex = 0;
      clearBuffer();
      Serial.println("ERR:CMD_TOO_LONG");
    }
  }
}

void processCommand(const char* cmd) {
  if (strcmp(cmd, "LED:1") == 0) {
    setLed(true);
    Serial.println("ACK:LED:1");
  }
  else if (strcmp(cmd, "LED:0") == 0) {
    setLed(false);
    Serial.println("ACK:LED:0");
  }
  else if (strcmp(cmd, "STATE?") == 0) {
    sendTelemetry();
  }
  else if (strlen(cmd) == 0) {
    // ignorar línea vacía
  }
  else {
    Serial.println("ERR:UNKNOWN_COMMAND");
  }
}

void setLed(bool state) {
  ledState = state;
  digitalWrite(LED_PIN, ledState ? HIGH : LOW);
}

void clearBuffer() {
  for (byte i = 0; i < sizeof(cmdBuffer); i++) {
    cmdBuffer[i] = '\0';
  }
}