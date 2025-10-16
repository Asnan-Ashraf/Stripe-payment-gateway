import express from "express";
import cors from "cors";
import Stripe from "stripe";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || "http://localhost:4200"
  })
);
app.use(express.json());

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// ---- Helpers ----
async function getOrCreateCustomerByEmail(email) {
  if (!email) throw new Error("Email is required");

  // Try to find an existing customer by email
  const existing = await stripe.customers.list({ email, limit: 1 });
  if (existing.data.length) return existing.data[0];

  // Create a new customer
  return await stripe.customers.create({ email, description: "ResolveCX test customer" });
}

function toCents(amountNumber) {
  // amountNumber is in major units (e.g., 29 -> $29). Convert to cents.
  const n = Number(amountNumber);
  if (!Number.isFinite(n)) throw new Error("Invalid amount");
  return Math.round(n * 100);
}

// -----------------------------
//  SECTION 1 — STRIPE CHECKOUT
// -----------------------------
app.post("/create-checkout-session", async (req, res) => {
  try {
    const { email, planId, planLabel, amount } = req.body;
    // amount is expected in cents already from frontend; validate
    if (!amount || !email || !planId || !planLabel) throw new Error("Missing required fields");

    // Create a Checkout Session.
    // customer_creation:"always" ensures a Customer object is created/linked.
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      customer_creation: "always",
      payment_method_types: ["card"], // card-only for this example
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: planLabel },
            unit_amount: Number.parseInt(amount, 10)
          },
          quantity: 1
        }
      ],
      success_url: `${process.env.FRONTEND_ORIGIN || "http://localhost:4200"}/success`,
      cancel_url: `${process.env.FRONTEND_ORIGIN || "http://localhost:4200"}/cancel`
    });

    res.json({ id: session.id });
  } catch (err) {
    console.error("❌ Checkout session error:", err.message);
    res.status(400).json({ message: err.message });
  }
});

// -------------------------------------------------
//  SECTION 2 — MULTI-CARD: LIST / ADD / SET DEFAULT
// -------------------------------------------------

// List saved card payment methods for a customer (by email)
app.get("/cards", async (req, res) => {
  try {
    const { email } = req.query;
    const customer = await getOrCreateCustomerByEmail(email);
    const pms = await stripe.paymentMethods.list({
      customer: customer.id,
      type: "card"
    });

    res.json({
      customerId: customer.id,
      defaultPaymentMethod: customer.invoice_settings?.default_payment_method || null,
      cards: pms.data.map(pm => ({
        id: pm.id,
        brand: pm.card.brand,
        last4: pm.card.last4,
        exp_month: pm.card.exp_month,
        exp_year: pm.card.exp_year
      }))
    });
  } catch (err) {
    console.error("❌ List cards error:", err.message);
    res.status(400).json({ message: err.message });
  }
});

// Create a SetupIntent for saving a new card
app.post("/create-setup-intent", async (req, res) => {
  try {
    const { email } = req.body;
    const customer = await getOrCreateCustomerByEmail(email);

    const setupIntent = await stripe.setupIntents.create({
      customer: customer.id,
      payment_method_types: ["card"],
      usage: "off_session" // good default for future charges
    });

    res.json({ clientSecret: setupIntent.client_secret, customerId: customer.id });
  } catch (err) {
    console.error("❌ SetupIntent error:", err.message);
    res.status(400).json({ message: err.message });
  }
});

// Detach (remove) a saved card
app.post("/detach-card", async (req, res) => {
  try {
    const { paymentMethodId } = req.body;
    const pm = await stripe.paymentMethods.detach(paymentMethodId);
    res.json({ success: true, paymentMethod: pm });
  } catch (err) {
    console.error("❌ Detach card error:", err.message);
    res.status(400).json({ message: err.message });
  }
});

// Set default card for invoicing
app.post("/set-default-card", async (req, res) => {
  try {
    const { email, paymentMethodId } = req.body;
    const customer = await getOrCreateCustomerByEmail(email);

    await stripe.customers.update(customer.id, {
      invoice_settings: { default_payment_method: paymentMethodId }
    });

    res.json({ success: true });
  } catch (err) {
    console.error("❌ Set default card error:", err.message);
    res.status(400).json({ message: err.message });
  }
});

app.get("/", (_, res) => res.send("✅ Stripe local server running"));

app.listen(4242, () => console.log("🚀 Server running on http://localhost:4242"));
