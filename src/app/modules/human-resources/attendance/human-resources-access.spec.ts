import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, UrlTree } from '@angular/router';
import { signal } from '@angular/core';
import { BehaviorSubject, firstValueFrom, isObservable, of } from 'rxjs';
import { AuthService } from 'src/app/core/services/auth.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { ModuleAccessGuard } from 'src/app/core/guards/module-access.guard';
import { ModuleAccessService } from 'src/app/core/services/module-access.service';
import { ModuleAccessState } from 'src/app/core/models/module-access.models';
import { NavContentComponent } from 'src/app/theme/layout/admin/navigation/nav-content/nav-content.component';
import { NavigationItems } from 'src/app/theme/layout/admin/navigation/navigation';

describe('Acceso a Recursos Humanos', () => {
  const state = new BehaviorSubject<ModuleAccessState>({ status: 'loaded', usuario: 'tester', modules: new Set(), error: null });
  const access = {
    get snapshot(): ModuleAccessState {
      return state.value;
    },
    state$: state.asObservable(),
    loadForUser: () => of(state.value.modules),
    hasAccess: (required: readonly string[], _mode: string, current = state.value) => required.some((module) => current.modules.has(module))
  };

  beforeEach(() => {
    state.next({ status: 'loaded', usuario: 'tester', modules: new Set(), error: null });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { getCurrentUser: () => ({ usuario: 'tester' }) } },
        { provide: ModuleAccessService, useValue: access },
        { provide: EmpresaContextService, useValue: { empresa: signal(null) } }
      ]
    });
  });

  it('oculta la opción a quien no tiene RRHH y la muestra cuando se concede', () => {
    const definition = NavigationItems[0].children?.find((item) => item.id === 'human-resources');
    expect(definition?.requiredModules).toEqual(['RRHH']);
    expect(definition?.hideWhenUnauthorized).toBeTrue();

    const nav = TestBed.runInInjectionContext(() => new NavContentComponent());
    const section = () => nav.navigations[0].children?.find((item) => item.id === 'human-resources');
    expect(section()?.hidden).toBeTrue();
    state.next({ status: 'loaded', usuario: 'tester', modules: new Set(['RRHH']), error: null });
    expect(section()?.hidden).toBeFalse();
  });

  it('deniega la navegación directa sin RRHH y la permite con el módulo', async () => {
    const guard = TestBed.inject(ModuleAccessGuard);
    const route: Route = { path: 'human-resources', data: { requiredModules: ['RRHH'] } };
    const denied = guard.canMatch(route, []);
    const deniedResult = isObservable(denied) ? await firstValueFrom(denied) : denied;
    expect(deniedResult instanceof UrlTree).toBeTrue();
    expect(TestBed.inject(Router).serializeUrl(deniedResult as UrlTree)).toContain('accesoDenegado=modulo');

    state.next({ status: 'loaded', usuario: 'tester', modules: new Set(['RRHH']), error: null });
    const granted = guard.canMatch(route, []);
    expect(isObservable(granted) ? await firstValueFrom(granted) : granted).toBeTrue();
  });
});
