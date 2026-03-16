import json
import logging
from typing import Callable, Optional

import paho.mqtt.client as mqtt

log = logging.getLogger("edge")


class MqttHandler:
    def __init__(self, host: str, port: int, topic_sensors: str, topic_control: str):
        self._topic_sensors = topic_sensors
        self._topic_control = topic_control
        self._connected = False
        self._on_command: Optional[Callable[[dict], None]] = None

        self._client = mqtt.Client(
            callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
            client_id="rpi-edge",
        )
        self._client.on_connect = self._on_connect
        self._client.on_disconnect = self._on_disconnect
        self._client.on_message = self._on_message

        self._host = host
        self._port = port

    def on_command(self, cb: Callable[[dict], None]):
        self._on_command = cb

    @property
    def is_connected(self) -> bool:
        return self._connected

    def start(self):
        log.info(f"Connecting to MQTT {self._host}:{self._port}")
        self._client.connect_async(self._host, self._port)
        self._client.loop_start()

    def stop(self):
        self._client.loop_stop()
        self._client.disconnect()
        log.info("MQTT disconnected")

    def publish(self, payload: dict) -> bool:
        if not self._connected:
            return False
        msg = json.dumps(payload)
        result = self._client.publish(self._topic_sensors, msg, qos=0)
        if result.rc == mqtt.MQTT_ERR_SUCCESS:
            log.debug(f"Published: {msg}")
            return True
        log.error(f"Publish failed: rc={result.rc}")
        return False

    def _on_connect(self, client, userdata, flags, rc, properties=None):
        if rc == 0:
            self._connected = True
            log.info("MQTT connected")
            client.subscribe(self._topic_control, qos=1)
            log.info(f"Subscribed to {self._topic_control} (QoS 1)")
        else:
            log.error(f"MQTT connect failed: rc={rc}")

    def _on_disconnect(self, client, userdata, flags, rc, properties=None):
        self._connected = False
        if rc != 0:
            log.warning(f"MQTT disconnected: rc={rc} — reconnecting")
        else:
            log.info("MQTT disconnected")

    def _on_message(self, client, userdata, msg: mqtt.MQTTMessage):
        if msg.topic != self._topic_control:
            return

        try:
            data = json.loads(msg.payload.decode())
        except (json.JSONDecodeError, UnicodeDecodeError) as e:
            log.warning(f"Bad MQTT command: {e}")
            return

        if not isinstance(data, dict) or "led" not in data or data["led"] not in (0, 1):
            log.warning(f"Invalid command payload: {msg.payload}")
            return

        log.info(f"Command received: led={data['led']}")
        if self._on_command:
            self._on_command(data)