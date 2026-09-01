
class Response:
    def __init__(self):
        self.response = {}

    def extend_response(self, response_part):
        if (self.check_response_part(response_part)):
            self.response.update(response_part)
        else:
            # error, prevent failure
            pass

    def check_response_part(self, response_part):
        pass

    def do_postprocessing(self):
        pass