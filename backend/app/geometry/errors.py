class DesignError(ValueError):
    """A design that cannot be manufactured. `code` is stable, `message` is for people."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message
