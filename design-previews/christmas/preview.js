(() => {
  const runner = document.querySelector('.reindeer-runner');
  const track = document.querySelector('.reindeer-track');
  const replay = document.querySelector('[data-replay]');
  const status = document.querySelector('.preview-status');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let entrance = null;
  let startTimer = null;
  let locale = 'en';
  const copy = {
    en: { announcement:'Handmade with care', announcementEnd:'A season for giving', home:'Home', collection:'Collection', atelier:'Our atelier', contact:'Contact', eyebrow:'Christmas at the atelier · 2026', headline:'Small treasures.<br><em>Warm Christmas<br>moments.</em>', body:'For the people who make your world a little warmer. Discover thoughtful, handcrafted pieces to give and to keep.', shop:'Discover the Christmas edit', photoCaption:'Made by hand. Given with love.', note:'The loveliest gifts come with a little soul.', editLabel:'A thoughtful little collection', editTitle:'The art of giving.', editLink:'Explore the pieces below ↓', productOneLabel:'For someone treasured', productOne:'The sculpted rose', productOneBody:'A delicate bloom, made to be kept close.', productTwoLabel:'A moment of softness', productTwo:'Flowers, by candlelight', productTwoBody:'Little everyday rituals, beautifully made.', productThreeLabel:'Something to remember', productThree:'A bouquet to keep', productThreeBody:'A sculptural piece for a thoughtful gift.', closingLabel:'From our atelier to your home', closing:'A little warmth goes a long way.', closingBody:'Objects made slowly. Moments that stay with you.', footer:'Atelier Marie · Handmade with love', compare:'Compare the other direction →', replay:'Replay reindeer', playing:'Reindeer crossing…', reduced:'Reduced motion: off', preview:'Design preview', conceptLabel:'Christmas collection', bag:'Shopping bag illustration', localeLabel:'Switch to Bulgarian' },
    bg: { announcement:'Създадено с грижа', announcementEnd:'Сезонът на подаръците', home:'Начало', collection:'Колекция', atelier:'Нашето ателие', contact:'Контакт', eyebrow:'Коледа в ателието · 2026', headline:'Малки съкровища.<br><em>Топли коледни<br>моменти.</em>', body:'За хората, които правят света ви по-топъл. Открийте ръчно създадени изделия, които да подарите или да запазите за себе си.', shop:'Открийте коледната селекция', photoCaption:'Създадено на ръка. Подарено с любов.', note:'Най-хубавите подаръци носят душа.', editLabel:'Малка колекция с много внимание', editTitle:'Изкуството да подаряваш.', editLink:'Разгледайте изделията по-долу ↓', productOneLabel:'За скъп човек', productOne:'Изваяната роза', productOneBody:'Нежен цвят за специалните моменти.', productTwoLabel:'Миг нежност', productTwo:'Цветя на светлината на свещи', productTwoBody:'Малки ежедневни ритуали, създадени с грижа.', productThreeLabel:'Нещо за спомен', productThree:'Букет, който остава', productThreeBody:'Красив жест за внимателно подбран подарък.', closingLabel:'От нашето ателие до вашия дом', closing:'Малко топлина. Много обич.', closingBody:'Изделия, създадени с търпение. Моменти, които остават.', footer:'Atelier Marie · Ръчна изработка с любов', compare:'Разгледайте другия вариант →', replay:'Повтори елена', playing:'Еленът преминава…', reduced:'Анимацията е изключена', preview:'Визуален преглед', conceptLabel:'Коледна колекция', bag:'Илюстрация на пазарска чанта', localeLabel:'Switch to English' }
  };
  function updateReplay() {
    replay.disabled = motion.matches;
    replay.textContent = copy[locale][motion.matches ? 'reduced' : entrance ? 'playing' : 'replay'];
  }
  function stop() {
    clearTimeout(startTimer);
    if (entrance) { entrance.onfinish = null; entrance.cancel(); entrance = null; }
    runner.classList.remove('walking');
    runner.style.opacity = '0';
    updateReplay();
  }
  function play() {
    stop();
    if (motion.matches || document.hidden) return;
    const rect = track.getBoundingClientRect();
    if (rect.top >= innerHeight || rect.bottom <= 0) return;
    runner.style.opacity = '1';
    runner.classList.add('walking');
    entrance = runner.animate([
      { transform: `translateX(${-runner.offsetWidth - 15}px)` },
      { transform: `translateX(${track.clientWidth + 15}px)` }
    ], { duration: 4900, easing: 'linear', fill: 'forwards' });
    updateReplay();
    entrance.onfinish = () => { stop(); status.textContent = locale === 'bg' ? 'Анимацията приключи.' : 'Entrance complete.'; };
  }
  replay.addEventListener('click', () => {
    stop();
    document.querySelector('.hero').scrollIntoView({ behavior: 'instant', block: 'center' });
    startTimer = setTimeout(play, 150);
  });
  document.querySelector('[data-language]').addEventListener('click', () => {
    locale = locale === 'en' ? 'bg' : 'en';
    document.documentElement.lang = locale;
    document.querySelectorAll('[data-copy]').forEach(node => {
      const key = node.dataset.copy;
      if (key === 'headline') node.innerHTML = copy[locale][key];
      else node.textContent = copy[locale][key];
    });
    const lang = document.querySelector('[data-language]');
    lang.textContent = locale === 'en' ? 'EN / BG' : 'BG / EN';
    lang.setAttribute('aria-label', copy[locale].localeLabel);
    document.querySelector('[data-bag]').setAttribute('aria-label', copy[locale].bag);
    updateReplay();
  });
  motion.addEventListener('change', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  new IntersectionObserver(entries => {
    if (!entries[0].isIntersecting && entrance) stop();
  }).observe(track);
  window.addEventListener('pagehide', stop);
  updateReplay();
  startTimer = setTimeout(play, 950);
})();
