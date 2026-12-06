import { HttpContextToken, type HttpInterceptorFn } from '@angular/common/http';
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
