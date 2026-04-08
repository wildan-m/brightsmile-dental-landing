# BrightSmile Dental - lead capture landing

Mobile-first landing page for a dental practice that books free new-patient consultations. Built as a single static page with a matching serverless proxy that forwards leads into Salesforce Web-to-Lead while preserving full UTM attribution.

## What it does

- Captures UTM parameters (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`) plus `gclid` and `fbclid` on landing.
- Stores attribution in `localStorage` on a first-touch basis so a visitor that bounces and returns directly still gets credited to the original campaign.
- Populates hidden form fields with attribution + landing page + referrer + first-seen timestamp on every submission.
- Honeypot field + client- and server-side validation.
- Submits JSON to a serverless proxy (`/api/lead`) which then forwards to Salesforce Web-to-Lead with the proper field mapping.
- Swaps the form for an inline thank-you state on success.

## Files

```
index.html              - landing page markup
styles.css              - layout, form card, trust strip, steps
app.js                  - attribution capture, validation, submission
api/lead.example.js     - Salesforce Web-to-Lead proxy (Next.js / Vercel style)
```

## Running locally

Open `index.html` directly, or serve the folder with any static server:

```
python3 -m http.server 8080
```

Test attribution capture by hitting the page with query params:

```
http://localhost:8080/?utm_source=google&utm_medium=cpc&utm_campaign=spring&gclid=test123
```

Fill out the form and check the `Network` tab - the POST to `/api/lead` will include all attribution fields.

## Deploying the proxy

`api/lead.example.js` is a drop-in Vercel / Next.js API route. Rename it to `lead.js`, set the environment variables below, and deploy alongside the landing page:

```
SF_ORG_ID        = your Salesforce 18-char org ID
SF_RETURN_URL    = any valid URL (Salesforce ignores it)
```

You will also need to update the custom field IDs (`00N0000000...`) in `api/lead.example.js` to match your Salesforce org's Lead custom fields.

## Field mapping

| Landing form field | Salesforce Lead field |
|--------------------|-----------------------|
| name               | FirstName + LastName  |
| phone              | Phone                 |
| email              | Email                 |
| reason             | Description           |
| utm_source         | Custom field          |
| utm_medium         | Custom field          |
| utm_campaign       | Custom field          |
| utm_term           | Custom field          |
| utm_content        | Custom field          |
| gclid              | Custom field          |
| landing_page       | Custom field          |
| referrer           | Custom field          |

## Why a proxy instead of posting directly to Salesforce?

Posting directly from the browser leaks the org ID, cannot enforce rate limits, and gives you no way to drop honeypot traffic before it reaches SF. The proxy keeps secrets on the server, rate-limits by IP, silently swallows bot submissions, and returns a clean JSON shape the landing page can react to.
