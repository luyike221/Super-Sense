import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, RouterOutlet } from '@angular/router';
import { Store } from '@ngrx/store';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProjectTabBarComponent } from '../../core-ui/project-tab-bar/project-tab-bar.component';
import { setActiveWorkContext } from '../../features/work-context/store/work-context.actions';
import { WorkContextType } from '../../features/work-context/work-context.model';

@Component({
  selector: 'project-layout',
  template: `
    <project-tab-bar />
    <div class="project-content">
      <router-outlet />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .project-content {
      flex: 1;
      overflow: auto;
      min-height: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ProjectTabBarComponent, RouterOutlet],
})
export class ProjectLayoutComponent {
  private _store = inject(Store);
  private _route = inject(ActivatedRoute);
  private _destroyRef = inject(DestroyRef);

  constructor() {
    const paramSource = this._route.parent?.paramMap ?? this._route.paramMap;
    paramSource.pipe(takeUntilDestroyed(this._destroyRef)).subscribe((params) => {
      const id = params.get('id');
      if (id) {
        this._store.dispatch(
          setActiveWorkContext({ activeId: id, activeType: WorkContextType.PROJECT }),
        );
      }
    });
  }
}
