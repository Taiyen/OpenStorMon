from pydantic import BaseModel, Field
from typing import Union, List, Any

class DataRequest(BaseModel):
    item_id: str = Field(..., alias='id')
    db_schema: str = Field(default="metrics", alias='schema')
    table: str
    metric: str

class DataPoint(BaseModel):
    dict[str, int]

class Timeseries(BaseModel):
    List[DataPoint]

class PredictiveAlertRequest(BaseModel):
    item_id: str
    table: str
    metric: str
    model: str
    threshold: float
    days_to_threshold: int
    db_schema: str = Field(default="metrics", alias='schema')

class PredictiveAlertResponse(BaseModel):
    triggered: bool
    request: PredictiveAlertRequest
    prediction: Any#Union[List[float], Timeseries, None]
    data: Any#Union[List[float], Timeseries, None]
