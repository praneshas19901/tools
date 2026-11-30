(() => {
  'use strict';

  const ALLOWED_CATEGORIES = new Set([
    'all',
    'productivity',
    'nutrition',
    'routine',
    'clinical',
    'fitness',
    'education',
  ]);

  const ACTIVE_CLASSES = ['bg-blue-600', 'text-white', 'shadow-sm'];
  const INACTIVE_CLASSES = [
    'bg-white',
    'dark:bg-slate-900',
    'text-slate-600',
    'dark:text-slate-300',
    'border',
    'border-slate-200',
    'dark:border-slate-800',
  ];

  const themeToggleBtn = document.getElementById('theme-toggle');
  const prevSlideBtn = document.getElementById('prev-slide');
  const nextSlideBtn = document.getElementById('next-slide');
  const searchInput = document.getElementById('search-input');
  const noResults = document.getElementById('no-results');
  const slides = Array.from(document.querySelectorAll('.carousel-slide'));
  const catButtons = Array.from(document.querySelectorAll('.cat-btn'));
  const cards = Array.from(document.querySelectorAll('.card-item'));

  let currentSlide = 0;

  function toggleDarkMode() {
    const isDark = document.documentElement.classList.toggle('dark');
    if (themeToggleBtn) {
      themeToggleBtn.setAttribute('aria-pressed', String(isDark));
    }
  }

  function showSlide(index) {
    slides.forEach((slide, i) => {
      slide.classList.toggle('active', i === index);
    });
  }

  function nextSlide() {
    if (slides.length === 0) return;
    currentSlide = (currentSlide + 1) % slides.length;
    showSlide(currentSlide);
  }

  function prevSlide() {
    if (slides.length === 0) return;
    currentSlide = (currentSlide - 1 + slides.length) % slides.length;
    showSlide(currentSlide);
  }

  function updateNoResults(visibleCount) {
    if (!noResults) return;
    noResults.classList.toggle('hidden', visibleCount > 0);
  }

  function filterCards() {
    if (!searchInput) return;
    const query = searchInput.value.trim().toLowerCase();
    let visibleCount = 0;

    cards.forEach((card) => {
      const text = (card.textContent || '').toLowerCase();
      const matches = text.includes(query);
      card.classList.toggle('hidden', !matches);
      if (matches) {
        visibleCount += 1;
      }
    });

    updateNoResults(visibleCount);
  }

  function filterCategory(category) {
    if (!ALLOWED_CATEGORIES.has(category)) return;

    catButtons.forEach((btn) => {
      const isSelected = btn.dataset.filter === category;
      btn.classList.remove(...ACTIVE_CLASSES, ...INACTIVE_CLASSES);
      btn.classList.add(...(isSelected ? ACTIVE_CLASSES : INACTIVE_CLASSES));
      btn.setAttribute('aria-pressed', String(isSelected));
    });

    let visibleCount = 0;
    cards.forEach((card) => {
      const cardCat = card.dataset.category || '';
      const matches = category === 'all' || cardCat === category;
      card.classList.toggle('hidden', !matches);
      if (matches) {
        visibleCount += 1;
      }
    });

    updateNoResults(visibleCount);

    if (searchInput) {
      searchInput.value = '';
    }
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', toggleDarkMode);
  }

  if (prevSlideBtn) {
    prevSlideBtn.addEventListener('click', prevSlide);
  }

  if (nextSlideBtn) {
    nextSlideBtn.addEventListener('click', nextSlide);
  }

  if (slides.length > 1) {
    window.setInterval(nextSlide, 5000);
  }

  if (searchInput) {
    searchInput.addEventListener('input', filterCards);
  }

  catButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const category = btn.dataset.filter || '';
      filterCategory(category);
    });
  });
})();
