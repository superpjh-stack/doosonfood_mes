class MesError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def fail(message, status=422, code="VALIDATION_ERROR"):
    raise MesError(status, code, message)
