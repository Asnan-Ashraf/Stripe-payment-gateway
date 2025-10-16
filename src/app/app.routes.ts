import { Routes } from '@angular/router';
import { Billing } from './billing/billing';
import { Success } from './success/success';
import { Cancel } from './cancel/cancel';

export const routes: Routes = [
  { path: '', component: Billing },
  { path: 'success', component: Success },
  { path: 'cancel', component: Cancel },
];
