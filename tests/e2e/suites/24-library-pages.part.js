  // Statements only: appended inside the Library suite after its marker
  //   // ── pages (shelf, falling book, reader) ──
  // It uses what that suite already has: `page` (signed in, 1280 wide), `check`, `B`.
  {
    const lib = {
      settle: () => page.waitForSelector('[data-reader]:not([data-turning])'),
      open: () => page.waitForSelector('[data-reader][data-phase=open]', { timeout: 30000 }),
      // Where the reader is: chapter, the number of the left (or only) page, and how its text starts.
      where: () => page.evaluate(() => {
        const first = document.querySelector('[data-page=left], [data-page=single]');
        return `${document.querySelector('[data-reader]').getAttribute('data-chapter')}:${first ? first.getAttribute('data-page-number') : '-'}`;
      }),
      text: () => page.evaluate(() => [...document.querySelectorAll('[data-page] .lib-body')].map((b) => b.innerText).join(' ').replace(/\s+/g, ' ').trim()),
      overflow: () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      halfTurned: () => page.evaluate(() => document.querySelectorAll('.lib-flip, .lib-slide').length + (document.querySelector('[data-reader]').hasAttribute('data-turning') ? 1 : 0)),
      edge: async (side) => {
        const box = await page.locator('.lib-book').boundingBox();
        await page.mouse.click(side === 'right' ? box.x + box.width - 14 : box.x + 14, box.y + box.height / 2);
      },
    };
    // Covers come from other servers. In the test they all fail, which is exactly when the drawn cover must appear.
    const blockCovers = (route) => (route.request().resourceType() === 'image' && !route.request().url().startsWith(B) ? route.abort() : route.continue());
    await page.route('**/*', blockCovers);

    // ── the shelf ──
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(B + '/library');
    await page.waitForSelector('[data-shelf] [data-book]');
    check('the sidebar has a Library entry, marked as the current page', (await page.locator('aside nav a[href="/library"]').getAttribute('aria-current')) === 'page');
    const shelfBooks = await page.locator('[data-shelf] [data-book]').count();
    check('the shelf shows books, each with a cover', shelfBooks > 0 && (await page.locator('[data-shelf] [data-book] [data-book-cover]').count()) === shelfBooks, String(shelfBooks));
    check('a shelf is a row of books standing on a board', (await page.locator('[data-shelf] .lib-shelf-board').count()) === (await page.locator('[data-shelf]').count()));
    await page.waitForSelector('[data-shelf] [data-book] [data-book-fallback]');
    const firstCover = page.locator('[data-shelf] [data-book]').first();
    check('a cover whose image fails is drawn from the title instead', (await firstCover.locator('[data-book-fallback]').count()) === 1 && (await firstCover.locator('img').count()) === 0 && (await firstCover.locator('[data-book-fallback]').innerText()).trim().length > 0, await firstCover.innerText());
    check('a cover keeps the 2:3 shape', await firstCover.locator('[data-book-cover]').evaluate((el) => { const r = el.getBoundingClientRect(); return Math.abs(r.height / r.width - 1.5) < 0.03; }));
    check('every book can be reached and named without seeing it', await page.locator('[data-shelf] [data-book]').evaluateAll((els) => els.every((e) => e.tagName === 'A' && (e.getAttribute('aria-label') || '').length > 5)));
    check('the page names the free libraries and links to them', (await page.locator('main a[href="https://www.gutenberg.org"]').count()) === 1 && (await page.locator('main a[href="https://archive.org"]').count()) === 1);
    await page.screenshot({ path: process.env.E2E_OUT + '/24-library-shelf.png', fullPage: true });

    // ── search ──
    await page.fill('[data-library-search]', 'pride');
    await page.waitForSelector('[data-library-results][data-status=done]', { timeout: 30000 });
    check('typing searches without pressing anything', (await page.locator('[data-library-results] [data-book]').count()) > 0);
    check('each result names its book and where it comes from', /Project Gutenberg|Internet Archive|Open Library|Wikisource/.test(await page.locator('[data-library-results] li').first().innerText()));
    check('the search is kept in the address', /\/library\?q=pride$/.test(page.url()), page.url());
    // One library is made to stay silent: the rest are shown, with a calm note.
    const silent = async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: { ...body, failed: ['archive'] } });
    };
    await page.route('**/api/library/search*', silent);
    await page.fill('[data-library-search]', 'pride and');
    await page.press('[data-library-search]', 'Enter');
    await page.waitForSelector('[data-library-failed]', { timeout: 30000 });
    check('when a library does not answer, the page says so and still shows the others', /Internet Archive did not answer just now/.test(await page.locator('[data-library-failed]').innerText()) && (await page.locator('[data-library-results] [data-book]').count()) > 0, await page.locator('[data-library-failed]').innerText());
    await page.unroute('**/api/library/search*', silent);
    await page.locator('[data-library-source=gutenberg]').click();
    await page.waitForSelector('[data-library-results][data-status=done]');
    check('a library can be chosen with a chip', (await page.locator('[data-library-source=gutenberg]').getAttribute('aria-pressed')) === 'true' && (await page.locator('[data-library-source=all]').getAttribute('aria-pressed')) === 'false');

    // ── phone: nothing wider than the screen, and a way in ──
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(B + '/library?q=pride');
    await page.waitForSelector('[data-library-results][data-status=done]', { timeout: 30000 });
    check('a search in the address is run on arrival', (await page.inputValue('[data-library-search]')) === 'pride' && (await page.locator('[data-library-results] [data-book]').count()) > 0);
    check('at 390px the library page is no wider than the screen', (await lib.overflow()) <= 0, String(await lib.overflow()));
    check('on a phone the Library is one tap away, in the top bar', await page.locator('header a[data-library-link]').isVisible());
    check('the phone bottom bar still has five places', (await page.locator('nav.fixed li').count()) === 5);
    await page.screenshot({ path: process.env.E2E_OUT + '/24-library-390.png', fullPage: true });

    // ── the fall, and the reader with two pages ──
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto(B + '/library');
    await page.waitForSelector('[data-shelf] [data-book]');
    const picked = page.locator('[data-shelf] [data-book]').first();
    const pickedId = await picked.getAttribute('data-book');
    const pickedAt = Date.now();
    await picked.click();
    const falling = await page.waitForSelector('[data-falling]', { state: 'attached', timeout: 1500 }).then(() => true, () => false);
    check('a picked book falls off the shelf', falling);
    await page.waitForURL('**/library/read/**', { timeout: 30000 });
    check('the fall ends in the reader for that book', page.url().endsWith('/library/read/' + encodeURIComponent(pickedId)), page.url());
    await lib.open();
    const took = Date.now() - pickedAt;
    await page.waitForFunction(() => !document.querySelector('[data-falling], .lib-fall-scrim'));
    check('nothing of the fall is left on the screen once the book is open', true);
    console.log('     the book was open ' + took + ' ms after the click');
    check('the open book shows two facing pages at 1280px', (await page.locator('[data-page=left]').count()) === 1 && (await page.locator('[data-page=right]').count()) === 1 && (await page.locator('[data-page=single]').count()) === 0);
    check('the reader has a name and takes the focus', await page.evaluate(() => { const r = document.querySelector('[data-reader]'); return r.getAttribute('role') === 'region' && (r.getAttribute('aria-label') || '').length > 8 && document.activeElement === r; }));
    check('the text sits inside its pages', await page.evaluate(() => [...document.querySelectorAll('[data-page] .lib-body')].every((b) => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1)));
    check('the pages are set in a serif face, justified', await page.locator('[data-page=left] .lib-body').evaluate((b) => /Palatino|Georgia|serif/.test(getComputedStyle(b).fontFamily) && getComputedStyle(b).textAlign === 'justify'));
    check('the reader says how far and which page', /^\d+%/.test((await page.locator('[data-reader-progress]').innerText()).trim()) && /Page 1 of \d+ in this chapter/.test(await page.locator('[data-reader-progress]').innerText()), await page.locator('[data-reader-progress]').innerText());
    check('the source is linked and opens in a new tab', await page.locator('[data-reader-source]').evaluate((a) => /^From /.test(a.innerText) && a.target === '_blank' && /noopener/.test(a.rel) && /^https:/.test(a.href)));
    check('going back is impossible on the first page', await page.locator('[data-reader-prev]').isDisabled());
    await page.screenshot({ path: process.env.E2E_OUT + '/24-reader-two-pages.png' });

    // ── turning pages ──
    const start = await lib.where();
    const startText = await lib.text();
    await page.click('[data-reader-next]');
    check('a turn is a page in the air', (await page.locator('.lib-flip').count()) === 1);
    await lib.settle();
    const second = await lib.where();
    check('the next button turns the page: number and text change', second !== start && (await lib.text()) !== startText, `${start} -> ${second}`);
    check('page changes are announced politely', await page.locator('[data-reader-announce]').evaluate((e) => e.getAttribute('aria-live') === 'polite' && /^Page \d+ of \d+$/.test(e.textContent.trim())));
    await page.keyboard.press('ArrowRight'); await lib.settle();
    const third = await lib.where();
    check('the right arrow key turns the page', third !== second, `${second} -> ${third}`);
    await lib.edge('left'); await lib.settle();
    check('a click on the left edge of the book turns back', (await lib.where()) === second, await lib.where());
    await page.keyboard.press('ArrowLeft'); await lib.settle();
    check('the left arrow key turns back to where it began', (await lib.where()) === start && (await lib.text()) === startText, await lib.where());
    await lib.edge('right'); await lib.settle();
    check('a click on the right edge of the book turns the page', (await lib.where()) === second, await lib.where());
    await page.click('[data-reader-prev]'); await lib.settle();
    check('the previous button turns back', (await lib.where()) === start, await lib.where());
    await page.keyboard.press('PageDown'); await lib.settle();
    await page.keyboard.press('PageUp'); await lib.settle();
    check('Page Down and Page Up turn too', (await lib.where()) === start);

    // Four presses one at a time, then the same four in a burst: the burst must end in the same
    // place (every press counts) with no page left in the air. The start is the book's first page,
    // so turning back four times always returns to it.
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); await lib.settle(); }
    const afterSlow = await lib.where();
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowLeft'); await lib.settle(); }
    check('four turns back reach the first page again', (await lib.where()) === start, await lib.where());
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await lib.settle();
    await page.waitForTimeout(150);
    check('rapid presses leave no half-turned page', (await lib.halfTurned()) === 0 && (await page.locator('[data-page=left]').count()) === 1, String(await lib.halfTurned()));
    check('and every rapid press counted', (await lib.where()) === afterSlow && afterSlow !== start, `${afterSlow} / ${await lib.where()}`);
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowLeft'); await lib.settle(); }

    // ── contents ──
    await page.click('[data-reader-contents]');
    await page.waitForSelector('[data-reader-sheet]');
    const chapters = await page.locator('[data-reader-chapter]').count();
    check('the contents list the chapters and mark the current one', chapters > 1 && (await page.locator('[data-reader-chapter][aria-current=true]').getAttribute('data-reader-chapter')) === '0', String(chapters));
    check('the contents offer a reading challenge for this book, and promise no XP for reading', (await page.locator('[data-reader-challenge]').getAttribute('href')).startsWith('/challenges/new?title=') && /no XP/.test(await page.locator('[data-reader-sheet]').innerText()));
    await page.click('[data-reader-chapter="1"]');
    await page.waitForSelector('[data-reader-sheet]', { state: 'detached' });
    check('choosing a chapter opens it at its first page', (await lib.where()) === '1:1' && (await page.locator('[data-page=left] .lib-opening').count()) === 1, await lib.where());
    await page.keyboard.press('End');
    check('End goes to the last page of the chapter', await page.evaluate(() => { const m = document.querySelector('[data-reader-progress]').innerText.match(/Page (\d+) of (\d+)/); return Number(m[2]) - Number(m[1]) <= 1; }));
    await page.keyboard.press('Home');
    check('Home goes back to its first', (await lib.where()) === '1:1');

    // ── text size ──
    await page.keyboard.press('ArrowRight'); await lib.settle();
    const sizeBefore = Number(await page.locator('[data-text-size]').getAttribute('data-text-size'));
    const pagesBefore = await page.evaluate(() => Number(document.querySelector('[data-reader-progress]').innerText.match(/of (\d+)/)[1]));
    const topLine = await page.evaluate(() => (document.querySelector('[data-page=left] .lib-block') || document.querySelector('[data-page] .lib-block')).innerText.replace(/\s+/g, ' ').trim().slice(0, 24));
    const fontBefore = await page.locator('[data-page=left] .lib-body').evaluate((b) => parseFloat(getComputedStyle(b).fontSize));
    await page.click('[data-text-size-up]');
    await page.waitForFunction((n) => Number(document.querySelector('[data-text-size]').getAttribute('data-text-size')) === n + 1, sizeBefore);
    const pagesAfter = await page.evaluate(() => Number(document.querySelector('[data-reader-progress]').innerText.match(/of (\d+)/)[1]));
    check('larger text is really larger, and the chapter is paginated again', (await page.locator('[data-page=left] .lib-body').evaluate((b) => parseFloat(getComputedStyle(b).fontSize))) > fontBefore && pagesAfter >= pagesBefore, `${pagesBefore} -> ${pagesAfter} pages`);
    check('and the place is kept: the same words are still on screen', (await lib.text()).includes(topLine), topLine);
    check('the larger text still sits inside its pages', await page.evaluate(() => [...document.querySelectorAll('[data-page] .lib-body')].every((b) => b.scrollHeight <= b.clientHeight + 1)));
    check('the text size is remembered on this device', (await page.evaluate(() => localStorage.getItem('ascend_library_text_size'))) === String(sizeBefore + 1));
    await page.click('[data-text-size-down]');
    await page.waitForFunction((n) => Number(document.querySelector('[data-text-size]').getAttribute('data-text-size')) === n, sizeBefore);
    check('back at the first size the words are still there', (await lib.text()).includes(topLine));

    // ── the place is saved, and found again ──
    const leftAt = await lib.where();
    const leftText = (await lib.text()).slice(0, 60);
    await page.waitForTimeout(2600);
    await page.reload();
    await lib.open();
    check('after a reload the book opens where it was left', (await lib.where()) === leftAt && (await lib.text()).slice(0, 60) === leftText, `${leftAt} -> ${await lib.where()}`);
    check('reading shows no clock, streak or points', !/\bXP\b|streak|minutes? read|\bmin\b/i.test(await page.evaluate(() => [...document.querySelector('[data-reader]').children].filter((c) => !c.classList.contains('lib-stage')).map((c) => c.innerText).join(' '))));
    await page.goto(B + '/library');
    await page.waitForSelector('[data-shelf] [data-book]');
    const listed = await page.locator(`[data-reading-list] [data-book="${pickedId}"]`).count();
    // Before the database file is run the place lives on the device only, and the list stays hidden.
    check('a book being read is under "Continue reading" with its percent (when the place reached the account)', listed === 0 ? (await page.locator('[data-reading-list]').count()) === 0 : /\d+%|Finished/.test(await page.locator(`[data-reading="${pickedId}"]`).innerText()));

    // ── phone: one page at a time ──
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(B + '/library/read/' + encodeURIComponent(pickedId));
    await lib.open();
    check('at 390px the reader shows one page', (await page.locator('[data-page=single]').count()) === 1 && (await page.locator('[data-page=left], [data-page=right]').count()) === 0);
    check('at 390px the reader is no wider than the screen', (await lib.overflow()) <= 0, String(await lib.overflow()));
    check('the turn buttons are at least 44px', await page.locator('[data-reader-next], [data-reader-prev]').evaluateAll((els) => els.every((e) => e.getBoundingClientRect().width >= 44 && e.getBoundingClientRect().height >= 44)));
    const phoneAt = await lib.where();
    await page.click('[data-reader-next]'); await lib.settle();
    check('on a phone the next button turns one page', (await lib.where()) !== phoneAt && (await lib.halfTurned()) === 0);
    await page.screenshot({ path: process.env.E2E_OUT + '/24-reader-390.png' });

    // ── reduced motion: no fall, no flip ──
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto(B + '/library');
    await page.waitForSelector('[data-shelf] [data-book]');
    await page.evaluate(() => {
      window.__fell = false;
      new MutationObserver(() => { if (document.querySelector('[data-falling]')) window.__fell = true; }).observe(document.body, { childList: true, subtree: true });
    });
    await page.locator('[data-shelf] [data-book]').first().focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/library/read/**', { timeout: 30000 });
    await lib.open();
    check('with reduced motion a book opens from the keyboard without falling', (await page.evaluate(() => window.__fell)) === false);
    const calmAt = await lib.where();
    await page.click('[data-reader-next]');
    check('with reduced motion the page changes at once, with no page in the air', (await lib.halfTurned()) === 0 && (await lib.where()) !== calmAt);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // ── light theme: paper is light ──
    await page.locator('aside [data-theme-option=light]').click();
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
    await page.waitForTimeout(250);
    const bright = (rgb) => { const m = rgb.match(/\d+(\.\d+)?/g).map(Number); return m[0] > 230 && m[1] > 225 && m[2] > 215; };
    const paper = await page.locator('[data-page=left]').evaluate((p) => [getComputedStyle(p).backgroundColor, getComputedStyle(p).color]);
    check('in the light theme the pages are off-white paper with dark ink', bright(paper[0]) && !bright(paper[1]), paper.join(' / '));
    await page.screenshot({ path: process.env.E2E_OUT + '/24-reader-light.png' });
    await page.locator('aside [data-theme-option=dark]').click();
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    await page.waitForTimeout(250);
    const darkPaper = await page.locator('[data-page=left]').evaluate((p) => getComputedStyle(p).backgroundColor);
    check('in the dark theme the pages are a deep warm paper, not black', await page.evaluate((rgb) => { const m = rgb.match(/\d+/g).map(Number); return m[0] > 15 && m[0] < 60 && m[0] >= m[2]; }, darkPaper), darkPaper);

    // ── challenges lead here, and back ──
    await page.goto(B + '/challenges/new?title=' + encodeURIComponent('Read “Walden”'));
    check('a reading challenge can start with the book’s title filled in', (await page.inputValue('#title')) === 'Read “Walden”');

    await page.unroute('**/*', blockCovers);
  }
