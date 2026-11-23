from utility.logger import log


class PredictionRequests:
    def __init__(self, requests):
        self.requests = []
        # hotfix
        self.is_valid = True
        for request in requests:
            try:
                self.requests.append(PredictionRequest(request))
            except:
                print(f"PredictionRequests: error on {request}")
                self.requests.append(PredictionRequest({}))

    def __iter__(self):
        self.it = 0
        return self

    def __next__(self):
        if self.it < len(self.requests):
            it_index = self.it
            self.it += 1
            return self.requests[it_index]
        else:
            raise StopIteration


class PredictionRequest:
    def __init__(self, request_data):
        self.request_data = request_data
        self.message = ""
        self.valid: bool = False

        if self.has_valid_data():
            self.valid = True
            self.analyzer_command  = request_data['command']
            self.schema            = request_data['schema']
            self.table             = request_data['table']
            self.metric            = request_data['column']
            self.item_id           = request_data['id']
            self.frequency         = request_data['frequency']
            self.maximal_value     = request_data['max']
            self.time_name         = "bucket"
        else:
            self.info = "NOT VALID"

    def is_valid(self) -> bool:
        return self.valid

    def has_valid_data(self) -> bool:
        # check dict
        if type(self.request_data) is not dict:
            log("WRONG request datatype!")
            self.message = f"Request is not in valid format."
            return False

        # workaround: poorly selected 'schema' field, shadows pydantic BaseModel attribute
        if not 'schema' in self.request_data and 'db_schema' in self.request_data:
            self.request_data['schema'] = self.request_data['db_schema']

        # check keys
        demanded_keys = ('command', 'schema', 'table', 'column', 'id', 'frequency', 'max')
        for key in demanded_keys:
            if not key in self.request_data:
                log(f"[!] Missing key - {key}")
                self.message = f"Request is not valid: missing {key}. Request must include {demanded_keys}"
                return False
            if not self.request_data[key] or self.request_data[key] is None:
                self.message = f"Request is not valid: missing value at {key}."
                return False

        if not self.is_command_valid():
            return False
        if not self.is_schema_valid():
            return False
        if not self.is_frequency_valid():
            return False
        if not self.is_frequency_command_implemented():
            return False

        return True

    def is_command_valid(self) -> bool:
        allowed_commands = ('predict_cpu', 'predict_memory', 'predict_capacity', 'predict_vm')
        if self.request_data['command'] in allowed_commands:
            return True
        else:
            self.message = f"Invalid command. Allowed commands: {allowed_commands}"
            return False

    # currently, all data are from metrics
    # NOTE: it is excessive info..
    def is_schema_valid(self) -> bool:
        if self.request_data['schema'] == 'metrics':
            return True
        else:
            self.message = "Invalid schema. It should be metrics"
            return False

    def is_frequency_valid(self) -> bool:
        allowed_freqs = ('1m', '5m', '20m', '1h', '6h', '1d')
        if self.request_data['frequency'] in allowed_freqs:
            return True
        else:
            self.message = f"Frequency not allowed. Supported are only: {allowed_freqs}"
            return False

    def is_frequency_command_implemented(self) -> bool:
        command = self.request_data['command']
        frequency = self.request_data['frequency']

        command_frequencies = {
            "predict_capacity": ["1d"],
            "predict_cpu": ["5m", "20m", "6h"],
            "predict_memory": ["5m", "20m", "6h"],
            "predict_vm": ["5m", "20m", "6h"]
        }

        if str(frequency) in command_frequencies[command]:
            return True
        else:
            self.message = f"Frequency {frequency} for command {command} is not implemented!"
            return False

    def show(self):
        if self.is_valid():
            print()
            print("ACCEPTED PARAMS")
            print("--------------------------------------")
            print(f"Analyzer command: {self.analyzer_command}")
            print(f"Schema:           {self.schema}")
            print(f"Table:            {self.table}")
            print(f"Metric:           {self.metric}")
            print(f"Item ID:          {self.item_id}")
            print(f"Frequency:        {self.frequency}")
            print(f"Maximal value:    {self.maximal_value}")
            print(f"Time name:        {self.time_name}")
            print("--------------------------------------")
            print()
        else:
            print(f"Invalid: {self.request_data}")

