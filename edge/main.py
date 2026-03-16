#!/usr/bin/env python3

import os
import sys
import time
import signal
import logging
import threading
from dotenv import load_dotenv

from serial_handler import SerialHandler
from mqtt_handler import MqttHandler
load_dotenv()


# ── Config from env ──────────────────────────────

def env(key: str, default: str = "") -> str:
    return os.environ.get(key, default)

def require(key: str) -> str:
    val = os.environ.get(key)
    if not val:
        print(f"Missing required env var: {key}")
        sys.exit(1)
    return val

SERIAL_PORT      = require("SERIAL_PORT")
SERIAL_BAUD      = int(env("SERIAL_BAUD", "115200"))
MQTT_HOST        = require("MQTT_HOST")
MQTT_PORT        = int(env("MQTT_PORT", "1883"))
TOPIC_SENSORS    = env("MQTT_TOPIC_SENSORS", "iot/demo/sensores")
TOPIC_CONTROL    = env("MQTT_TOPIC_CONTROL", "iot/demo/control")
PUBLISH_INTERVAL = float(env("PUBLISH_INTERVAL", "2"))
LOG_LEVEL        = env("LOG_LEVEL", "INFO").upper()

# ── Logging ──────────────────────────────────────

logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger("edge")

# ── State ────────────────────────────────────────

latest_reading: dict | None = None
reading_lock = threading.Lock()
running = True

# ── Callbacks ────────────────────────────────────

def on_telemetry(data: dict):
    global latest_reading
    with reading_lock:
        latest_reading = data

def on_command(data: dict, serial: SerialHandler):
    cmd = f"LED:{data['led']}"
    log.info(f"Routing command → serial: {cmd}")
    if not serial.send(cmd):
        log.error(f"Failed to send: {cmd}")

# ── Main ─────────────────────────────────────────

def main():
    global running

    log.info(f"Serial:  {SERIAL_PORT} @ {SERIAL_BAUD}")
    log.info(f"MQTT:    {MQTT_HOST}:{MQTT_PORT}")
    log.info(f"Publish: every {PUBLISH_INTERVAL}s")

    ser = SerialHandler(SERIAL_PORT, SERIAL_BAUD)
    mq = MqttHandler(MQTT_HOST, MQTT_PORT, TOPIC_SENSORS, TOPIC_CONTROL)

    ser.on_telemetry(on_telemetry)
    mq.on_command(lambda data: on_command(data, ser))

    def shutdown(sig, _frame):
        global running
        log.info(f"Received {signal.Signals(sig).name}, shutting down")
        running = False

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    ser.start()
    mq.start()

    log.info("Edge service running")

    while running:
        time.sleep(PUBLISH_INTERVAL)

        with reading_lock:
            payload = latest_reading

        if payload and mq.is_connected:
            mq.publish(payload)

    ser.stop()
    mq.stop()
    log.info("Edge service stopped")


if __name__ == "__main__":
    main()
