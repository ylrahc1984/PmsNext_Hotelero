import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { EMPTY, Subject } from 'rxjs';
import { AuthService } from 'src/app/core/services/auth.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { ModuleAccessService } from 'src/app/core/services/module-access.service';
import { NavContentComponent } from './nav-content/nav-content.component';
import { NavigationItem, NavigationItems } from './navigation';
import { navigationItemMatchesUrl } from './navigation-route.util';

describe('Navegación de recepción de facturas', () => {
  const purchases = NavigationItems[0].children!.find((item) => item.id === 'compras-inventario')!;
  const reception = purchases.children!.find((item) => item.id === 'recepcion-facturas')!;

  function matches(item: NavigationItem, url: string): boolean {
    return navigationItemMatchesUrl(item, url);
  }

  it('mantiene activa Consulta de Compras al importar XML y al registrar artículos', () => {
    for (const url of ['/compras/recepcion-facturas', '/compras/recepcion-facturas/nueva-compra-articulos',
      '/compras/importacion-facturas', '/compras/importacion-facturas/?origen=compra#archivo']) {
      expect(matches(reception, url)).toBeTrue();
      expect(matches(purchases, url)).toBeTrue();
    }
    expect(matches(reception, '/compras/recepcion-facturas-otra')).toBeFalse();
    expect(matches(reception, '/compras/importacion-facturas-otra')).toBeFalse();
  });

  it('mantiene expandido Compras e Inventario al navegar a importar XML y volver a artículos', () => {
    const events = new Subject<NavigationEnd>();
    const router = { url: '/compras/recepcion-facturas/nueva-compra-articulos', events };
    TestBed.configureTestingModule({ providers: [
      { provide: Router, useValue: router },
      { provide: AuthService, useValue: { getCurrentUser: () => null } },
      { provide: EmpresaContextService, useValue: { empresa: signal(null) } },
      { provide: ModuleAccessService, useValue: {
        snapshot: { status: 'loaded', usuario: '', modules: new Set(['INVCO']), error: null },
        state$: EMPTY, hasAccess: () => true
      } }
    ] });
    const component = TestBed.runInInjectionContext(() => new NavContentComponent());
    expect(component.expandedRootId).toBe('compras-inventario');

    for (const url of ['/compras/importacion-facturas', '/compras/recepcion-facturas/nueva-compra-articulos']) {
      router.url = url;
      events.next(new NavigationEnd(1, url, url));
      expect(component.expandedRootId).toBe('compras-inventario');
    }

    router.url = '/compras/proveedores';
    events.next(new NavigationEnd(2, router.url, router.url));
    expect(component.expandedRootId).toBe('compras-inventario');
    router.url = '/dashboard';
    events.next(new NavigationEnd(3, router.url, router.url));
    expect(component.expandedRootId).toBe('dashboard');
  });
});
