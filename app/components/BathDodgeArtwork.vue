<template>
  <!-- 목욕 싫어 멍! 게임에서 실제로 쓰는 그림(public/images/games/bath-dodge/)으로 만든 썸네일 -->
  <div class="bath-dodge-artwork" aria-hidden="true">
    <img class="bg" src="/images/games/bath-dodge/cover-bg.jpg" alt="">
    <img class="boss" src="/images/games/bath-dodge/boss-hose-attack.png" alt="">
    <img class="drop drop-a" src="/images/games/bath-dodge/atk-water-drop.png" alt="">
    <img class="drop drop-b" src="/images/games/bath-dodge/atk-water-drop.png" alt="">
    <img class="dog red" src="/images/games/bath-dodge/kong-red-run1.png" alt="">
    <img class="dog blue" src="/images/games/bath-dodge/kkami-blue-run2.png" alt="">
  </div>
</template>
<style scoped>
.bath-dodge-artwork { position:relative; width:100%; height:100%; overflow:hidden; border-radius:inherit; background:#8cc65a; }
.bg { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:center 62%; transform:scale(1.35); }
.boss { position:absolute; left:50%; top:2%; height:54%; width:auto; transform:translateX(-50%); filter:drop-shadow(0 6px 4px rgba(40, 60, 20, .2)); }
.drop { position:absolute; width:7%; }
.drop-a { left:28%; top:40%; }
.drop-b { right:28%; top:52%; transform:scale(.8); }
.dog { position:absolute; bottom:2%; height:56%; width:auto; filter:drop-shadow(0 6px 4px rgba(40, 60, 20, .2)); }
/* 콩이는 오른쪽, 깜이는 왼쪽으로 도망간다 */
.red { left:6%; }
.blue { right:6%; transform:scaleX(-1); }
</style>
