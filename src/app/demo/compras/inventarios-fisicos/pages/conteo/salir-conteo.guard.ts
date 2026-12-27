import { CanDeactivateFn } from '@angular/router';

export const salirConteoGuard: CanDeactivateFn<{ confirmarSalida(): boolean }> = (component) => component.confirmarSalida();
