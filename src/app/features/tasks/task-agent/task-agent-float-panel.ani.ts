import { animate, style, transition, trigger } from '@angular/animations';
import {
  ANI_ENTER_TIMING,
  ANI_LEAVE_TIMING,
} from '../../../ui/animations/animation.const';

/** 与 --s (8px) 一致；动画 AST 不能使用 CSS 变量 */
const PANEL_SLIDE_PX = '8px';

export const taskAgentFloatPanelAnimation = [
  trigger('panelIn', [
    transition(':enter', [
      style({ opacity: 0, transform: `translateY(${PANEL_SLIDE_PX})` }),
      animate(
        ANI_ENTER_TIMING,
        style({ opacity: 1, transform: 'translateY(0)' }),
      ),
    ]),
    transition(':leave', [
      animate(
        ANI_LEAVE_TIMING,
        style({ opacity: 0, transform: `translateY(${PANEL_SLIDE_PX})` }),
      ),
    ]),
  ]),
];
