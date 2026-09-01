"""
Detection request DTO data classes and validation.

"""
from pydantic import BaseModel, Field
from typing import Union
from dateutil import parser
from datetime import datetime, timedelta
import time

class SingleDetectionRequest(BaseModel):
    detection_mode: str
    last_alert: Union[str, None]
    sensitivity: float # 0 to 100
    item_id: str = Field(..., alias='id')
    db_schema: str = Field(default="metrics", alias='schema')
    table: str
    metric: str
    repeat: Union[int, float] = 5 # xormon alert repeat in minutes
    label: str = ""
    xormon_alert_id: Union[str, None] = None # development usage
    frequency: str


class DetectionResponse:
    def __init__(self, request):
        #init: empty response
        self.result = {}
        self.msg = "Not computed"
        self.state = "UNK"
        self.request = request
    def setup(self, result, msg, state):
        pass
    def set_result(self, result):
        self.result = result
    def set_msg(self, msg):
        self.msg = msg
    def set_state(self, state):
        self.state = state
    def as_dict(self):
        return {
            "result": self.result,
            "msg": self.msg,
            "state": self.state,
            "request": self.request
        }


class DetectionRequest():
    def __init__(self, request: SingleDetectionRequest):

        self.detection_mode  = request.detection_mode
        self.last_alert      = request.last_alert
        self.sensitivity     = request.sensitivity
        self.frequency       = request.frequency
        self.item_id         = request.item_id
        self.schema          = request.db_schema
        self.table           = request.table
        self.metric          = request.metric
        self.repeat          = request.repeat
        self.label           = request.label

        self.validity_msg    = ""

    @staticmethod
    def allowed_detection_modes():
        # TODO: allowed from shared dict
        return {
            "test-all-on",
            "test-all-off",
            "shift-basic",
            "experimental-shift"
        }

    @staticmethod
    def development_detection_modes():
        # used for testing
        return {
            "test-all-on",
            "test-all-off",
            "experimental-shift"
        }

    def is_valid(self) -> bool:
        """
        Use self.validity_msg to check reason
        """

        allowed_detection_modes = DetectionRequest.allowed_detection_modes()

        if not self.detection_mode in allowed_detection_modes:
            self.validity_msg = f"detection_mode must be within {allowed_detection_modes}"
            return False

        # TODO: is date? is it in allowed range?
        if self.sensitivity < 0 or self.sensitivity > 100:
            self.validity_msg = "sensitivity must be within [0,100]"
            return False

        allowed_freqs = ['1m','5m','1h']
        if not self.frequency in allowed_freqs:
            self.validity_msg = f"frequency must be in {allowed_freqs}"
            return False

        self.validity_msg = "OK"
        return True

    def is_executable(self) -> bool:
        """
        Validation: delta(time, last_alert_time) >= repeat
        TODO: change to last processed time
        """
        if self.last_alert == None:
            return True
        if parser.parse(self.last_alert).timestamp() <= (time.time() - self.repeat * 60):
            return True
        return False

    def path_identifier(self) -> str:
        if self.is_valid():
            return f"{self.detection_mode}-{self.item_id}"
        else:
            return "x"

    def pic_label(self) -> str:
        if self.is_valid():
            return f"{self.label} - {self.detection_mode}"
        else:
            return ""

