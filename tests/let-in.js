const puppeteer = require('puppeteer-core');

const pressLetIn = () => {
  setInterval(() => {
    const dialog = document.getElementById('knock');
    if (dialog && dialog.open) {
      document.getElementById('knockYes').click();
    }
  }, 50);
};

async function launch(options) {
  const browser = await puppeteer.launch(options);
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async () => {
    const page = await newPage();
    await page.evaluateOnNewDocument(pressLetIn);
    return page;
  };
  await (await browser.pages())[0].evaluateOnNewDocument(pressLetIn);
  return browser;
}

module.exports = { launch };
