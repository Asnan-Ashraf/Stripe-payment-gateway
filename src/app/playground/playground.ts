import { AfterViewInit, Component, OnInit } from '@angular/core';
import { loadStripe, Stripe, StripeCardElement, StripeElements } from '@stripe/stripe-js';
import { environment } from '../../environment/environment';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

@Component({
  selector: 'app-playground',
  imports: [ReactiveFormsModule],
  templateUrl: './playground.html',
  styleUrl: './playground.scss',
})
export class Playground implements AfterViewInit {
  checkoutForm!: FormGroup;
  stripePromise: Promise<Stripe | null>;
  elements!: StripeElements;
  card!: StripeCardElement;
  loading = false;
  message = '';

  constructor(private fb: FormBuilder) {
    this.stripePromise = loadStripe(environment.stripePublishableKey);

    this.checkoutForm = this.fb.group({
      name: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      amount: [1000, [Validators.required, Validators.min(1)]], // amount in cents
    });
  }

  async ngAfterViewInit() {
    const stripe = await this.stripePromise;
    if (!stripe) return;

    this.elements = stripe.elements();
    this.card = this.elements.create('card', { hidePostalCode: true });
    this.card.mount('#card-element');
  }

  async handlePay() {
  if (this.checkoutForm.invalid) {
    this.message = 'Please fill all fields.';
    return;
  }

  const stripe = await this.stripePromise;
  if (!stripe) return;

  const { name, email, amount } = this.checkoutForm.value;

  // Step 1 — Create PaymentMethod client-side
  const { paymentMethod, error } = await stripe.createPaymentMethod({
    type: 'card',
    card: this.card,
    billing_details: { name, email },
  });

  if (error) {
    this.message = error.message || 'Payment failed.';
    return;
  }

  // Step 2 — Send PaymentMethod to backend to create & confirm intent
  const response = await fetch('http://localhost:4242/create-payment-intent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentMethodId: paymentMethod.id,
      amount: amount,
    }),
  });

  const data = await response.json();
  console.log('Backend response:', data);

  // ✅ Show correct UI message
  if (data.success && data.paymentIntent?.status === 'succeeded') {
    this.message = '✅ Payment successful!';
    console.log('PaymentIntent:', data.paymentIntent);
  } else {
    this.message = '❌ Payment failed: ' + data.message;
    console.error('Payment failed:', data);
  }
}

}
