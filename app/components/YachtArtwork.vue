<template>
  <div class="yacht-artwork" aria-hidden="true">
    <div class="table-line" />
    <span class="caption">LUCKY DICE CLUB</span>
    <div class="dice-row"><svg v-for="(face,i) in [3,5,6]" :key="face" viewBox="0 0 100 100" :style="{transform:`translateY(${i===1?-14:8}px) rotate(${[-13,7,17][i]}deg)`}"><rect x="4" y="10" width="92" height="86" rx="19" fill="#a8b19a"/><rect x="4" y="3" width="92" height="86" rx="19" fill="#faf8e9"/><circle v-for="(point,n) in (face===3?[[28,25],[50,46],[72,67]]:face===5?[[28,25],[72,25],[50,46],[28,67],[72,67]]:[[28,25],[72,25],[28,46],[72,46],[28,67],[72,67]])" :key="n" :cx="point[0]" :cy="point[1]" r="6" fill="#214b3a"/></svg></div>
    <span class="tagline">A LITTLE LUCK. A LITTLE STRATEGY.</span>
  </div>
</template>
<style scoped>
.yacht-artwork{position:relative;display:flex;align-items:center;justify-content:center;min-height:180px;width:100%;height:100%;overflow:hidden;background:radial-gradient(ellipse at 40% 25%,#315e48,#143c30);border-radius:inherit}.table-line{position:absolute;inset:7%;border:1px solid #b4caa030;border-radius:18px}.caption,.tagline{position:absolute;color:#d7e0b4;font-size:10px;letter-spacing:3px}.caption{top:17%}.tagline{bottom:14%;font-size:8px;letter-spacing:2px}.dice-row{display:flex;align-items:center;justify-content:center;width:65%;gap:3%}.dice-row svg{width:30%;filter:drop-shadow(0 10px 5px #061e2230)}
</style>
