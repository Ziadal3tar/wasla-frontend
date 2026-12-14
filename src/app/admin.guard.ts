import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AccountService } from './account.service';
export const adminOnly: CanActivateFn = (route) => {
  const auth = inject(AccountService),
    router = inject(Router);
  if (auth.demo && route.data['mode'] === 'identity') return router.parseUrl('/admin');
  if (auth.demo) return auth.admin() || router.parseUrl('/admin-access');
  const p = auth.remote()?.permissions;
  if (!p) return router.parseUrl('/admin-access');
  const mode = route.data['mode'];
  const oldQueues: Record<string, string> = {
    'drivers:review': 'accounts/results/joining',
    'drivers:changes': 'accounts/results/changes',
    'users:pending': 'identity',
    'settlements:pending': 'settlements/results/pending',
    'tickets:urgent': 'tickets/results/urgent',
    'tickets:open': 'tickets/results/open',
    'appeals:pending': 'appeals/results/appeals',
  };
  const target = oldQueues[mode + ':' + route.queryParamMap.get('filter')];
  if (target && !route.paramMap.has('id')) return router.parseUrl('/admin/' + target);
  if (mode === 'audit' && Object.values(p).some(Boolean)) return true;
  if (
    (mode === 'identity' && p.identity) ||
    mode === 'home' ||
    (mode === 'accounts' && p.operations) ||
    (mode === 'appeals' && p.operations && p.review) ||
    (mode === 'tickets' && p.review) ||
    (['finance', 'settlements'].includes(mode) && p.finance) ||
    (['orders', 'areas', 'settings', 'content'].includes(mode) && p.operations)
  )
    return true;
  return router.parseUrl(
    p.operations
      ? '/admin/accounts'
      : p.review
        ? '/admin/tickets'
        : p.finance
          ? '/admin/finance'
          : p.identity
            ? '/admin/identity'
            : '/admin-access',
  );
};
