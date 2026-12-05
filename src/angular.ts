import { Injectable } from '@angular/core';
import {
  HttpContextToken,
  type HttpInterceptor,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { defer, finalize } from 'rxjs';
import { showRequest, type RequestMask } from './network';

export const LOADMASK = new HttpContextToken<RequestMask>(() => undefined);

export const loadMaskInterceptor: HttpInterceptorFn = (request, next) => {
  const metadata = request.context.get(LOADMASK);
  if (metadata === undefined) return next(request);
  return defer(() => {
    const done = showRequest(metadata);
    return defer(() => next(request)).pipe(finalize(done));
  });
};

@Injectable()
export class LoadMaskInterceptor implements HttpInterceptor {
  intercept(...[request, next]: Parameters<HttpInterceptor['intercept']>) {
    return loadMaskInterceptor(request, (req) => next.handle(req));
  }
}
