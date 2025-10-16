import { Component, AfterViewInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { loadStripe, Stripe, StripeElements, StripeCardElement } from '@stripe/stripe-js';
import { environment } from '../../environment/environment';
import { BillingService } from '../services/billing';

type CardVM = { id: string; brand: string; last4: string; exp_month: number; exp_year: number; };


@Component({
  selector: 'app-billing',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './billing.html',
  styleUrl: './billing.scss'
})
export class Billing implements AfterViewInit{
  // Stripe
  stripePromise: Promise<Stripe | null> = loadStripe(environment.stripePublishableKey);
  elements!: StripeElements;
  addCardElement!: StripeCardElement;

  // UI state
  msg = signal<string>('');
  loading = signal<boolean>(false);

  // SECTION 1 — Subscribe (Stripe Checkout)
  checkoutForm: FormGroup;

  plans = [
    { id: 'basic', label: 'Basic Plan — $9/month', amountUsd: 9 },
    { id: 'pro',   label: 'Pro Plan — $29/month', amountUsd: 29 },
    { id: 'team',  label: 'Team Plan — $99/month', amountUsd: 99 }
  ];

  // SECTION 2 — Multi-card management
  cardForm: FormGroup;
  cards: CardVM[] = [];
  defaultPaymentMethod: string | null = null;

  constructor(readonly fb: FormBuilder, readonly api: BillingService) {
    this.checkoutForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      planId: [this.plans[1].id, Validators.required] // default: Pro
    });

    this.cardForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]]
    });
  }

  async ngAfterViewInit() {
    const stripe = await this.stripePromise;
    if (!stripe) return;

    // Prepare Elements for "Add card" (Section 2)
    this.elements = stripe.elements();
    this.addCardElement = this.elements.create('card', { hidePostalCode: true });
    this.addCardElement.mount('#add-card-element');
  }

  // -----------------------------
  // SECTION 1 — Stripe Checkout
  // -----------------------------
  async startCheckout() {
    if (this.checkoutForm.invalid) {
      this.msg.set('Please enter a valid email and select a plan.');
      return;
    }

    const stripe = await this.stripePromise;
    if (!stripe) return;

    this.loading.set(true);
    this.msg.set('');

    const email = this.checkoutForm.value.email;
    const planId = this.checkoutForm.value.planId;
    const plan = this.plans.find(p => p.id === planId)!;
    const amountCents = Math.round(plan.amountUsd * 100);

    try {
      const session = await this.api.post<{ id: string }>('/create-checkout-session', {
        email,
        planId,
        planLabel: plan.label,
        amount: amountCents
      });

      const { error } = await stripe.redirectToCheckout({ sessionId: session.id });
      if (error) this.msg.set(error.message || 'Checkout redirection failed');
    } catch (err: any) {
      this.msg.set(err.message || 'Failed to create checkout session');
    } finally {
      this.loading.set(false);
    }
  }

  // -----------------------------------------
  // SECTION 2 — Multiple cards (save/list/etc)
  // -----------------------------------------
  async refreshCards() {
    if (this.cardForm.invalid) {
      this.msg.set('Enter an email to load saved cards.');
      return;
    }
    this.loading.set(true);
    this.msg.set('');

    try {
      const { cards, defaultPaymentMethod } = await this.api.get<{
        cards: CardVM[]; defaultPaymentMethod: string | null;
      }>('/cards', { email: this.cardForm.value.email });

      this.cards = cards;
      this.defaultPaymentMethod = defaultPaymentMethod;
      if (cards.length === 0) this.msg.set('No saved cards yet.');
    } catch (err: any) {
      this.msg.set(err.message || 'Failed to load cards');
    } finally {
      this.loading.set(false);
    }
  }

  async addCard() {
    if (this.cardForm.invalid) {
      this.msg.set('Enter an email first.');
      return;
    }

    const stripe = await this.stripePromise;
    if (!stripe) return;

    this.loading.set(true);
    this.msg.set('');

    try {
      // 1) Ask backend for a SetupIntent client_secret bound to this customer email
      const { clientSecret } = await this.api.post<{ clientSecret: string }>('/create-setup-intent', {
        email: this.cardForm.value.email
      });

      // 2) Confirm the card setup on the client
      const { error, setupIntent } = await stripe.confirmCardSetup(clientSecret, {
        payment_method: {
          card: this.addCardElement
        }
      });

      if (error) {
        this.msg.set(error.message || 'Failed to save card');
      } else if (setupIntent?.status === 'succeeded') {
        this.msg.set('✅ Card saved');
        await this.refreshCards();
      } else {
        this.msg.set('Unexpected setup status: ' + setupIntent?.status);
      }
    } catch (err: any) {
      this.msg.set(err.message || 'Failed to save card');
    } finally {
      this.loading.set(false);
    }
  }

  async detachCard(paymentMethodId: string) {
    this.loading.set(true);
    this.msg.set('');

    try {
      await this.api.post('/detach-card', { paymentMethodId });
      this.msg.set('Card removed.');
      await this.refreshCards();
    } catch (err: any) {
      this.msg.set(err.message || 'Failed to remove card');
    } finally {
      this.loading.set(false);
    }
  }

  async setDefault(paymentMethodId: string) {
    if (this.cardForm.invalid) {
      this.msg.set('Enter an email first.');
      return;
    }

    this.loading.set(true);
    this.msg.set('');

    try {
      await this.api.post('/set-default-card', {
        email: this.cardForm.value.email,
        paymentMethodId
      });
      this.msg.set('Default payment method updated.');
      await this.refreshCards();
    } catch (err: any) {
      this.msg.set(err.message || 'Failed to set default card');
    } finally {
      this.loading.set(false);
    }
  }
}
