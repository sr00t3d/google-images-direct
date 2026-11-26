# Google Images Direct

Click an image in Google Images, then choose **Open original image** to open the image file in a new tab. The button appears in the bottom-right corner when Google exposes a direct image URL for the selected preview.

## Install

You need a userscript manager such as Tampermonkey, Violentmonkey, or Greasemonkey.

1. Open `google-images-direct.user.js` from this repository.
2. Copy the full script into a new userscript in your manager.
3. Save it, then open a Google Images search and select an image.

## Supported searches

The script runs on `google.com/search` and `www.google.com/search` when image search is active (`udm=2` or `tbm=isch`).

## When the button is missing

Google sometimes provides only a thumbnail or proxy URL instead of the image's direct URL. The script skips those results rather than opening the wrong page. Google can also change its page markup, which may affect preview detection.

## Development

Run the tests and syntax check with Node.js:

```sh
node --test test/userscript.test.cjs
node --check google-images-direct.user.js
```
