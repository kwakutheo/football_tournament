import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const status = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const schemaMismatch = exception instanceof Prisma.PrismaClientKnownRequestError
      && (exception.code === 'P2021' || exception.code === 'P2022');
    const exceptionResponse = exception instanceof HttpException
      ? exception.getResponse()
      : schemaMismatch
        ? 'The API database schema is out of date. Apply the pending Prisma migrations and redeploy the API.'
      : 'Internal server error';

    if (!(exception instanceof HttpException)) {
      this.logger.error(
        `${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : String(exception)
      );
    }

    response.status(status).json({
      statusCode: status,
      message: typeof exceptionResponse === 'string'
        ? exceptionResponse
        : (exceptionResponse as { message?: unknown }).message ?? 'Request failed',
      path: request.url,
      timestamp: new Date().toISOString()
    });
  }
}
