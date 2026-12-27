# Support bot

A customer support bot that answers from a business's own FAQ, checks orders, and passes the chat to a person when it isn't sure.

It never writes its own facts. Two small open models find the right answer, and the bot replies with the words the business wrote.

## What it does

- Understands questions asked in different words, and names the answer it used
- Offers a few likely answers when it isn't sure, and says so when it doesn't know
- Checks an order only when the order number and email both match
- Sends health, legal, payment and food safety messages straight to a person
- Lists the questions it couldn't answer, so the team can add the answer once
- Works for another business when you paste its FAQ

## Accuracy

`npm run accuracy` asks 52 questions that were not used for tuning. They were written by the same author as the FAQ, so treat this as a guide.

| | Answered | Offered as a choice | Passed on | Wrong |
|---|---|---|---|---|
| 37 questions the FAQ covers | 23 | 11 | 2 | 1 |

It correctly gave no answer to all 15 questions the FAQ doesn't cover.

## Run it

```
npm install
npm start
```

Then open http://localhost:3000. `npm test` runs the conversation tests.

## Limits of the demo

- English only
- Chats, tickets and new answers are kept in the visitor's browser, not in a database
- Orders are made up. A real shop would connect its own order system
- Handovers show in the page. A real setup would send them by email, Slack or a help desk

## Use it for a real business

Put its answers in `public/shop.js`, then run `npm run prepare-shop`.

## Models

`all-MiniLM-L6-v2` and `ms-marco-MiniLM-L-6-v2` by sentence-transformers, both Apache-2.0, run with ONNX Runtime (MIT). They run on the server, so there is no AI account and no cost per message.
