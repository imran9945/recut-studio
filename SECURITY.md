# Security

Please report a vulnerability privately through [GitHub's private reporting form](https://github.com/imran9945/recut-studio/security/advisories/new), not in a public issue.
Include the steps to reproduce it and what an attacker could do with it.

Only the latest version on `main` gets fixes.

- The API key stays on the server. It is never sent to the browser, and errors from the model's API are not passed on, because they can repeat the request.
- A transcript leaves the browser only when someone presses Write drafts, and then only the words of that clip.
- The passage is marked off from the instructions, which makes it harder for a transcript to give the model orders, but not impossible. The model has no tools and its answer is only ever shown as text.
- Drafts are limited by address. Behind a proxy, every visitor has the proxy's address and shares one limit.
