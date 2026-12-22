import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import type { AuthUser } from './auth-user.js';
import { runInRequestContext } from './request-context.js';

/** Makes the signed-in user and their firm available to the Prisma extensions for the whole request. */
@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const user = context.switchToHttp().getRequest<Request & { user?: AuthUser }>().user;
    if (!user) return next.handle();
    return new Observable((subscriber) =>
      runInRequestContext({ userId: user.userId, businessId: user.businessId }, () =>
        next.handle().subscribe(subscriber),
      ),
    );
  }
}
