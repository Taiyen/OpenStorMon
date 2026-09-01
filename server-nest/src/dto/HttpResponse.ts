export const StatusCodes = {
  SUCCESS: 200,
  CREATED: 201,
  ERROR: 400,
  UNAUTHORIZED: 401,
};

export class HttpResponse {
  error(response, message: string) {
    response.status(StatusCodes.ERROR).send({
      statusCode: StatusCodes.ERROR,
      message: message,
    });
  }
  unauthorized(response) {
    response.status(StatusCodes.UNAUTHORIZED).send({
      statusCode: StatusCodes.UNAUTHORIZED,
      message: 'Unauthorized access (missing/bad token?)',
    });
  }
  success(response, message: string = null) {
    if (message) {
      response.status(StatusCodes.SUCCESS).send({
        statusCode: StatusCodes.SUCCESS,
        message: message,
      });
    } else {
      response.status(200).send();
    }
  }
  created(response, message: string = null) {
    if (message) {
      response.status(StatusCodes.CREATED).send({
        statusCode: StatusCodes.CREATED,
        message: message,
      });
    } else {
      response.status(StatusCodes.CREATED).send();
    }
  }
  json(response, json) {
    response.status(StatusCodes.SUCCESS).send(json);
  }
}
