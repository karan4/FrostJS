import { Injectable } from '@angular/core';
import {
  HttpContextToken,
  type HttpInterceptor,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { defer, finalize } from 'rxjs';
import { showRequest, type RequestMask } from './network';

export const FROST = new HttpContextToken<RequestMask>(() => undefined);

export const frostInterceptor: HttpInterceptorFn = (request, next) => {
  const metadata = request.context.get(FROST);
  if (metadata === undefined) return next(request);
  return defer(() => {
    const done = showRequest(metadata);
    return defer(() => next(request)).pipe(finalize(done));
  });
};

@Injectable()
export class FrostInterceptor implements HttpInterceptor {
  intercept(...[request, next]: Parameters<HttpInterceptor['intercept']>) {
    return frostInterceptor(request, (req) => next.handle(req));
  }
}

export { FROST as LOADMASK, FrostInterceptor as LoadMaskInterceptor, frostInterceptor as loadMaskInterceptor };
