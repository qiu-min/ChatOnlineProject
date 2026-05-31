import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'user',
      component: () => import('../components/ChatRoom.vue'),
    },
    {
      path: '/agent',
      name: 'agent',
      component: () => import('../components/AgentConsole.vue'),
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

export default router
