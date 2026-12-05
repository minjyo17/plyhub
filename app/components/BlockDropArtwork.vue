<template>
  <svg class="game-artwork" viewBox="0 0 640 420" preserveAspectRatio="xMidYMid slice" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect width="640" height="420" rx="24" fill="#16123A"/>
    <circle cx="140" cy="330" r="200" fill="#2B2466" fill-opacity=".55"/>
    <!-- 보드 -->
    <rect x="230" y="30" width="180" height="360" rx="14" fill="#221C52"/>
    <!-- 떨어지는 T 블록 + 그림자 -->
    <g fill="#B57BFF"><rect x="284" y="48" width="34" height="34" rx="5"/><rect x="250" y="84" width="34" height="34" rx="5"/><rect x="284" y="84" width="34" height="34" rx="5"/><rect x="318" y="84" width="34" height="34" rx="5"/></g>
    <g fill="#B57BFF" fill-opacity=".22"><rect x="284" y="228" width="34" height="34" rx="5"/><rect x="250" y="264" width="34" height="34" rx="5"/><rect x="284" y="264" width="34" height="34" rx="5"/><rect x="318" y="264" width="34" height="34" rx="5"/></g>
    <!-- 쌓인 블록 -->
    <g fill="#4DD9FF"><rect x="352" y="264" width="34" height="34" rx="5"/><rect x="352" y="300" width="34" height="34" rx="5"/></g>
    <g fill="#FF9F4D"><rect x="250" y="300" width="34" height="34" rx="5"/><rect x="284" y="300" width="34" height="34" rx="5"/><rect x="318" y="300" width="34" height="34" rx="5"/></g>
    <!-- 지워지는 줄 -->
    <rect x="240" y="338" width="160" height="38" rx="8" fill="#FFF3B0" fill-opacity=".9"/>
    <g fill="#5FE08A"><rect x="250" y="340" width="34" height="34" rx="5"/></g><g fill="#5B8CFF"><rect x="284" y="340" width="34" height="34" rx="5"/></g><g fill="#FFD84D"><rect x="318" y="340" width="34" height="34" rx="5"/></g><g fill="#FF6B7A"><rect x="352" y="340" width="34" height="34" rx="5"/></g>
    <path d="M200 357h22M418 357h22" stroke="#FFF3B0" stroke-width="5" stroke-linecap="round"/>
    <path d="M520 120h14M527 113v14M110 110h12M116 104v12" stroke="#B9AFFF" stroke-width="3" stroke-linecap="round"/>
    <!-- 다음 블록 -->
    <rect x="450" y="200" width="110" height="110" rx="14" fill="#221C52"/>
    <g fill="#4DD9FF"><rect x="461" y="238" width="22" height="22" rx="4"/><rect x="483" y="238" width="22" height="22" rx="4"/><rect x="505" y="238" width="22" height="22" rx="4"/><rect x="527" y="238" width="22" height="22" rx="4"/></g>
  </svg>
</template>
<style scoped>.game-artwork { display:block; width:100%; height:100%; object-fit:cover; }</style>
