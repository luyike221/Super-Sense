import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatTabNav, MatTabLink, MatTabNavPanel } from '@angular/material/tabs';
import { MatIcon } from '@angular/material/icon';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { T } from '../../t.const';

interface TabConfig {
  route: string;
  icon: string;
  label: string;
}

@Component({
  selector: 'project-tab-bar',
  templateUrl: './project-tab-bar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatTabNav,
    MatTabLink,
    MatTabNavPanel,
    MatIcon,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
  ],
})
export class ProjectTabBarComponent {
  readonly T = T;

  readonly tabs: TabConfig[] = [
    { route: 'tasks', icon: 'checklist', label: T.MH.TASKS },
    { route: 'planner', icon: 'calendar_today', label: T.MH.PLANNER },
    { route: 'schedule', icon: 'timeline', label: T.MH.SCHEDULE },
    { route: 'worklog', icon: 'history', label: T.MH.WORKLOG },
    { route: 'metrics', icon: 'bar_chart', label: T.MH.METRICS },
  ];
}
