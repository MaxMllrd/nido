// Refait connecter-sa-banque.pdf à partir de tutoriel.html. Il faut Playwright : node docs/banque/pdf.cjs
const { chromium } = require('playwright')
const { join } = require('path')
;(async () => {
  const navigateur = await chromium.launch()
  const page = await navigateur.newPage()
  await page.goto('file://' + join(__dirname, 'tutoriel.html'))
  await page.pdf({
    path: join(__dirname, 'connecter-sa-banque.pdf'), preferCSSPageSize: true, printBackground: true, tagged: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;margin:0 18mm;font:8px sans-serif;color:#5c6a63;text-align:right">Nido Banque · <span class="pageNumber"></span>/<span class="totalPages"></span></div>',
  })
  await navigateur.close()
})()
