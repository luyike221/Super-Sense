import { Routes } from '@angular/router';
import { WorklogComponent } from '../features/worklog/worklog.component';
import { QuickHistoryComponent } from '../features/quick-history/quick-history.component';
import { DailySummaryComponent } from '../pages/daily-summary/daily-summary.component';
import { MetricPageComponent } from '../pages/metric-page/metric-page.component';
import { ProjectTaskPageComponent } from '../pages/project-task-page/project-task-page.component';
import { ProjectLayoutComponent } from '../pages/project-layout/project-layout.component';

const SHARED_CONTEXT_ROUTES: Routes = [
  {
    path: 'worklog',
    component: WorklogComponent,
    data: { page: 'worklog' },
  },
  {
    path: 'quick-history',
    component: QuickHistoryComponent,
    data: { page: 'quick-history' },
  },
  {
    path: 'daily-summary',
    component: DailySummaryComponent,
    data: { page: 'daily-summary' },
  },
  {
    path: 'daily-summary/:dayStr',
    component: DailySummaryComponent,
    data: { page: 'daily-summary' },
  },
  {
    path: 'metrics',
    component: MetricPageComponent,
    data: { page: 'metrics' },
  },
];

// 标签路由保持不变（不嵌套 layout，没有 tab bar）
export const TAG_CHILD_ROUTES: Routes = [...SHARED_CONTEXT_ROUTES];

// 项目路由：嵌套在 ProjectLayoutComponent（含 tab bar）下
export const PROJECT_CHILD_ROUTES: Routes = [
  {
    path: '',
    component: ProjectLayoutComponent,
    children: [
      { path: '', redirectTo: 'tasks', pathMatch: 'full' },
      {
        path: 'tasks',
        component: ProjectTaskPageComponent,
        data: { page: 'project-tasks' },
      },
      {
        path: 'planner',
        loadComponent: () =>
          import('../pages/project-planner-page/project-planner-page.component').then(
            (m) => m.ProjectPlannerPageComponent,
          ),
        data: { page: 'project-planner' },
      },
      {
        path: 'schedule',
        loadComponent: () =>
          import('../pages/project-schedule-page/project-schedule-page.component').then(
            (m) => m.ProjectSchedulePageComponent,
          ),
        data: { page: 'project-schedule' },
      },
      ...SHARED_CONTEXT_ROUTES,
    ],
  },
];
