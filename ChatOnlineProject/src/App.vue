<script setup lang="ts">
</script>

<template>
  <!-- <nav class="role-switcher">
    <RouterLink to="/" class="role-link" exact-active-class="active">
      用户端
    </RouterLink>
    <RouterLink to="/agent" class="role-link" active-class="active">
      客服端
    </RouterLink>
  </nav> -->

  <RouterView />
</template>

<style scoped>
.role-switcher {
  display: flex;
  gap: 0;
  background: #3f2f18;
  padding: 0;
  position: sticky;
  top: 0;
  z-index: 100;
}

.role-link {
  flex: 1;
  text-align: center;
  padding: 10px 0;
  color: #b5a08a;
  text-decoration: none;
  font-size: 14px;
  font-weight: 600;
  transition: all 0.2s;
  border-bottom: 3px solid transparent;
}

.role-link:hover {
  color: #ffd089;
}

.role-link.active {
  color: #ffd089;
  border-bottom-color: #ffb347;
  background: rgba(255, 179, 71, 0.08);
}
</style>
