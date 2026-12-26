# Invoice to sheet

Reads invoice PDFs, scans and photos, checks them, and puts them in a spreadsheet. Anything that looks wrong waits for a person.

## What it does

- Finds the supplier, invoice number, dates, currency, subtotal, discount, shipping, tax, total, PO number, tax ID and line items.
- Shows where on the page each value came from.
- Checks that the amounts add up, that line items match the subtotal, and that the invoice isn't a duplicate.
- Reads scans and photos in the browser. Text PDFs need no AI, so they cost nothing to read.
- Exports to Excel or CSV, copies for Google Sheets, or sends to a Google Sheet.
- Can watch Gmail by itself, through the Google script or n8n.

## Run it on your computer

You need Node.js 20 or newer.

    npm install
    npm start

Open http://localhost:3000. Run the tests with `npm test`, and the accuracy check with `npm run accuracy` or `npm run accuracy -- hard`.

## Put it online

1. Push this folder to a new GitHub repo and import it in Vercel. No settings are needed for the public demo.
2. Stop here for a portfolio link. With no keys set, the server refuses to read or send anything.

## Connect a Google Sheet

1. Make a new Google Sheet. Open Extensions > Apps Script and paste in `google-sheet/Code.gs`. Save, then reload the sheet.
2. Choose Invoices > Set up this sheet. Copy the secret it shows.
3. In Apps Script choose Deploy > New deployment > Web app. Run as **Me**, access **Anyone**. Copy the web app address.
4. In Vercel, add `APP_KEY` (a long password you make up), `SHEET_URL` and `SHEET_SECRET`, then redeploy.
5. Open the app, type the access key, and press Send to Google Sheet.

"Anyone" is needed so the server can reach the script. The secret is what stops other people adding rows, so keep it private.

## Read invoices from Gmail

Use one of these, not both.

**Google script:** in the sheet choose Invoices > Connect the app for Gmail, then Check Gmail every 15 minutes. Emails labelled `invoices` are read, and then moved to `invoices-done`.

**n8n:** import `n8n/invoice-emails-to-sheet.json`. Replace YOUR-APP in the two web request steps, add a Header Auth credential named `x-app-key` holding your APP_KEY, connect Gmail, and change the email address in the last step.

## Reading scans on the server

Add `ANTHROPIC_API_KEY` in Vercel. The AI is used only when the rules can't read an invoice, or when you press Read again with AI. Each use costs a little on your Anthropic account, and the invoice is sent to Anthropic.

## What has been tested

- 68 invented invoices in two sets: 60 varied layouts and 8 harder ones made with a different PDF engine. All fields read correctly. The rules were improved using these same files, so expect lower accuracy on real invoices from new suppliers.
- A handful of real invoices and receipts, including Stripe's format. They exposed several mistakes, now fixed, and the layouts are part of the tests.
- The server, the Google script and the n8n code steps pass automated tests against stand-ins for Google and the AI service. **They have not been run against live Google, n8n or Anthropic accounts.** Try each with a test invoice first.

## Limits

- Scans are read in English. Other languages need another Tesseract language file.
- The server accepts files up to 3 MB, and the browser up to 20 MB.
- `$` is read as US dollars unless the page says otherwise, and the app says so.

Uses PDF.js and Tesseract.js, both under the Apache 2.0 licence.
