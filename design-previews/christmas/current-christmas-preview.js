(() => {
  const stage = document.querySelector('.sleigh-stage');
  const craft = document.querySelector('.sleigh-flight');
  const art = document.querySelector('.sleigh-craft');
  const star = document.querySelector('.sleigh-star');
  const replay = document.querySelector('[data-replay]');
  const status = document.querySelector('.preview-status');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const animations = new Set();
  let locale = 'en';
  let startTimer;
  let running = false;
  let sequence = 0;
  const copy = {
    en: { signIn:'Sign In', announcement:'Handmade with care', announcementEnd:'A season for giving', home:'Home', collection:'Collection', atelier:'Our atelier', contact:'Contact', eyebrow:'Christmas at the atelier · 2026', headline:'Small treasures.<br><em>Warm Christmas<br>moments.</em>', body:'For the people who make your world a little warmer. Discover thoughtful, handcrafted pieces to give and to keep.', shop:'Discover the Christmas edit', photoCaption:'Made by hand. Given with love.', note:'The loveliest gifts come with a little soul.', editLabel:'A thoughtful little collection', editTitle:'The art of giving.', editLink:'Explore the pieces below ↓', productOneLabel:'For someone treasured', productOne:'The sculpted rose', productOneBody:'A delicate bloom, made to be kept close.', productTwoLabel:'A moment of softness', productTwo:'Flowers, by candlelight', productTwoBody:'Little everyday rituals, beautifully made.', productThreeLabel:'Something to remember', productThree:'A bouquet to keep', productThreeBody:'A sculptural piece for a thoughtful gift.', closingLabel:'From our atelier to your home', closing:'A little warmth goes a long way.', closingBody:'Objects made slowly. Moments that stay with you.', footer:'Atelier Marie · Handmade with love', compare:'Compare the earlier directions →', replay:'Replay sleigh', playing:'Sleigh flying…', reduced:'Reduced motion: off', preview:'Design preview', conceptLabel:'Christmas collection', bag:'Shopping bag illustration', localeLabel:'Switch to Bulgarian' },
    bg: { signIn:'Вход', announcement:'Създадено с грижа', announcementEnd:'Сезонът на подаръците', home:'Начало', collection:'Колекция', atelier:'Нашето ателие', contact:'Контакт', eyebrow:'Коледа в ателието · 2026', headline:'Малки съкровища.<br><em>Топли коледни<br>моменти.</em>', body:'За хората, които правят света ви по-топъл. Открийте ръчно създадени изделия, които да подарите или да запазите за себе си.', shop:'Открийте коледната селекция', photoCaption:'Създадено на ръка. Подарено с любов.', note:'Най-хубавите подаръци носят душа.', editLabel:'Малка колекция с много внимание', editTitle:'Изкуството да подаряваш.', editLink:'Разгледайте изделията по-долу ↓', productOneLabel:'За скъп човек', productOne:'Изваяната роза', productOneBody:'Нежен цвят за специалните моменти.', productTwoLabel:'Миг нежност', productTwo:'Цветя на светлината на свещи', productTwoBody:'Малки ежедневни ритуали, създадени с грижа.', productThreeLabel:'Нещо за спомен', productThree:'Букет, който остава', productThreeBody:'Красив жест за внимателно подбран подарък.', closingLabel:'От нашето ателие до вашия дом', closing:'Малко топлина. Много обич.', closingBody:'Изделия, създадени с търпение. Моменти, които остават.', footer:'Atelier Marie · Ръчна изработка с любов', compare:'Разгледайте другия вариант →', replay:'Повтори шейната', playing:'Шейната лети…', reduced:'Анимацията е изключена', preview:'Визуален преглед', conceptLabel:'Коледна колекция', bag:'Илюстрация на пазарска чанта', localeLabel:'Switch to English' }
  };

  function updateReplay() {
    replay.disabled = motion.matches;
    replay.textContent = copy[locale][motion.matches ? 'reduced' : running ? 'playing' : 'replay'];
  }
  function stop() {
    sequence++;
    clearTimeout(startTimer);
    for (const animation of animations) { animation.onfinish = null; animation.cancel(); }
    animations.clear();
    craft.style.opacity = '0';
    star.style.opacity = '0';
    stage.dataset.phase = 'idle';
    running = false;
    updateReplay();
  }
  function cubic(a, b, c, d, t) {
    const u = 1-t;
    return u*u*u*a + 3*u*u*t*b + 3*u*t*t*c + t*t*t*d;
  }
  async function play() {
    stop();
    const currentSequence = sequence;
    if (motion.matches || document.hidden) return;
    try { await art.decode(); } catch { return; }
    if (currentSequence !== sequence || motion.matches || document.hidden) return;
    const w = innerWidth, h = innerHeight;
    const size = art.getBoundingClientRect().width;
    const destination = { x: w*.86, y: Math.max(68,h*.14) };
    const frames = [];
    for (let i=0; i<=64; i++) {
      const t=i/64;
      const x=cubic(-size*.52,w*.24,w*.66,destination.x,t);
      const y=cubic(h*.81,h*.74,h*.32,destination.y,t);
      const scale=1-.985*Math.pow(t,1.65);
      frames.push({
        offset:t,
        transform:'translate('+x+'px,'+y+'px) scale('+scale+') rotate('+(-7*Math.sin(t*Math.PI))+'deg)',
        opacity:t<.91 ? 1 : Math.max(0,(1-t)/.09)
      });
    }
    running=true;
    stage.dataset.phase='flying';
    updateReplay();
    const flight=craft.animate(frames,{duration:6400,easing:'linear',fill:'forwards'});
    animations.add(flight);
    flight.onfinish=()=>{
      if (currentSequence !== sequence) return;
      stage.dataset.phase='star';
      craft.style.opacity='0';
      star.style.left=destination.x+'px';
      star.style.top=destination.y+'px';
      const sparkle=star.animate([
        {offset:0,opacity:0,transform:'translate(-50%,-50%) scale(.12) rotate(-15deg)'},
        {offset:.28,opacity:1,transform:'translate(-50%,-50%) scale(1) rotate(0deg)'},
        {offset:.55,opacity:.8,transform:'translate(-50%,-50%) scale(.8) rotate(12deg)'},
        {offset:1,opacity:0,transform:'translate(-50%,-50%) scale(0) rotate(30deg)'}
      ],{duration:850,easing:'ease-out',fill:'forwards'});
      animations.add(sparkle);
      sparkle.onfinish=()=>{
        if (currentSequence !== sequence) return;
        stop();
        status.textContent=locale==='bg'?'Шейната изчезна в звезда.':'The sleigh has disappeared into a star.';
      };
    };
  }
  replay.addEventListener('click',()=>void play());
  document.querySelector('[data-language]').addEventListener('click',()=>{
    locale=locale==='en'?'bg':'en';
    document.documentElement.lang=locale;
    document.querySelector('.preview-login').href='http://127.0.0.1:3000/'+locale+'/account';
    document.querySelectorAll('[data-copy]').forEach(node=>{
      const key=node.dataset.copy;
      if(key==='headline')node.innerHTML=copy[locale][key];
      else node.textContent=copy[locale][key];
    });
    const button=document.querySelector('[data-language]');
    button.textContent=locale==='en'?'EN / BG':'BG / EN';
    button.setAttribute('aria-label',copy[locale].localeLabel);
    document.querySelector('[data-bag]').setAttribute('aria-label',copy[locale].bag);
    updateReplay();
  });
  motion.addEventListener('change',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('resize',stop);
  window.addEventListener('pagehide',stop);
  updateReplay();
  startTimer=setTimeout(()=>void play(),1100);
})();
