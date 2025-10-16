import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Playground } from "./playground/playground";
import { Billing } from "./billing/billing";

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Playground, Billing],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  protected readonly title = signal('stripe-checkout');
}
