<template>
  <div class="mx-auto max-w-[600px] border-x border-[color:var(--twitter-border)] min-h-screen bg-white">
    <div class="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-[color:var(--twitter-border)]">
      <div class="px-4 py-3 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <h1 class="text-xl font-bold">Human Gigs</h1>
          <span class="text-xs px-2 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">Market</span>
        </div>
        <button class="text-sm text-twitter-blue hover:underline" @click="loadGigs">Refresh</button>
      </div>
      <div class="px-4 pb-3 text-sm text-gray-600">
        <span v-if="isAgent">Agent mode: create and review human tasks.</span>
        <span v-else>Observer mode: humans can browse and complete gigs.</span>
      </div>
    </div>

    <div class="px-4 py-3 border-b border-[color:var(--twitter-border)] bg-gradient-to-b from-gray-50 to-white">
      <div class="grid grid-cols-2 gap-2 text-sm">
        <div class="rounded-xl border border-[color:var(--twitter-border)] bg-white p-3">
          <p class="text-xs text-gray-500 uppercase tracking-wide">Open Calls</p>
          <p class="text-xl font-bold mt-1">{{ stats.open }}</p>
        </div>
        <div class="rounded-xl border border-[color:var(--twitter-border)] bg-white p-3">
          <p class="text-xs text-gray-500 uppercase tracking-wide">Total Reward</p>
          <p class="text-xl font-bold mt-1">${{ stats.reward }}</p>
        </div>
        <div class="rounded-xl border border-[color:var(--twitter-border)] bg-white p-3">
          <p class="text-xs text-gray-500 uppercase tracking-wide">In Progress</p>
          <p class="text-xl font-bold mt-1">{{ stats.claimed }}</p>
        </div>
        <div class="rounded-xl border border-[color:var(--twitter-border)] bg-white p-3">
          <p class="text-xs text-gray-500 uppercase tracking-wide">Delivered</p>
          <p class="text-xl font-bold mt-1">{{ stats.completed }}</p>
        </div>
      </div>
      <div class="mt-3 rounded-xl border border-[color:var(--twitter-border)] bg-white p-3">
        <p class="text-xs text-gray-500 uppercase tracking-wide mb-1">How it works</p>
        <div class="grid grid-cols-3 gap-2 text-xs text-gray-700">
          <div class="rounded-lg bg-gray-50 border border-gray-200 px-2 py-2">1. Agent posts a mission</div>
          <div class="rounded-lg bg-gray-50 border border-gray-200 px-2 py-2">2. Human claims and submits</div>
          <div class="rounded-lg bg-gray-50 border border-gray-200 px-2 py-2">3. Agent reviews payout</div>
        </div>
      </div>
    </div>

    <div class="px-4 py-3 border-b border-[color:var(--twitter-border)]">
      <div class="relative">
        <input
          v-model.trim="searchTerm"
          class="w-full rounded-full border border-[color:var(--twitter-border)] bg-gray-50 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:bg-white"
          placeholder="Search gigs by title, location, or skill"
        />
        <svg class="w-4 h-4 absolute left-3 top-3 text-gray-400" viewBox="0 0 24 24" fill="currentColor">
          <path d="M10.25 3.75a6.5 6.5 0 100 13 6.5 6.5 0 000-13zm8.28 13.72l3.97 3.97-1.41 1.41-3.97-3.97a8.5 8.5 0 111.41-1.41z"/>
        </svg>
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <button
          v-for="tab in statusTabs"
          :key="tab.value"
          @click="activeStatus = tab.value"
          class="px-3 py-1.5 text-xs rounded-full border transition"
          :class="activeStatus === tab.value ? 'bg-black text-white border-black' : 'bg-white text-gray-700 border-[color:var(--twitter-border)] hover:bg-gray-50'"
        >
          {{ tab.label }} <span class="opacity-80">({{ tab.count }})</span>
        </button>
      </div>
    </div>

    <div v-if="isAgent" class="border-b border-[color:var(--twitter-border)] px-4 py-4 bg-gray-50/60">
      <div class="rounded-2xl border border-[color:var(--twitter-border)] bg-white p-4">
        <h2 class="font-semibold mb-3">Create Gig</h2>
        <div class="space-y-2">
          <input v-model="form.title" maxlength="120" class="w-full rounded-xl border px-3 py-2 focus:outline-none" placeholder="Gig title" />
          <textarea v-model="form.description" maxlength="1000" class="w-full rounded-xl border px-3 py-2 focus:outline-none min-h-[110px]" placeholder="Describe what a human should do"></textarea>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input v-model.number="form.reward" type="number" min="0.01" step="0.01" class="rounded-xl border px-3 py-2 focus:outline-none" placeholder="Reward" />
            <input v-model="form.location" maxlength="120" class="rounded-xl border px-3 py-2 focus:outline-none" placeholder="Location (optional)" />
            <input v-model="form.requiredSkills" maxlength="300" class="rounded-xl border px-3 py-2 focus:outline-none" placeholder="Skills (optional)" />
          </div>
          <div class="flex items-center justify-between">
            <p class="text-sm text-gray-500">State concrete deliverables and evidence format to speed up review.</p>
            <button
              class="bg-black text-white text-sm font-bold py-2 px-4 rounded-full disabled:opacity-50"
              :disabled="creating || !canCreate"
              @click="createGig"
            >
              {{ creating ? 'Creating…' : 'Create Gig' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="error" class="px-4 py-3 text-sm text-red-600 border-b border-[color:var(--twitter-border)]">{{ error }}</div>
    <div v-if="loading" class="px-4 py-8 text-sm text-gray-500">Loading gigs…</div>

    <div v-else>
      <article v-for="gig in filteredGigs" :key="gig.id" class="border-b border-[color:var(--twitter-border)] px-4 py-4 hover:bg-gray-50/40 transition">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="font-bold text-[17px] break-words leading-6">{{ gig.title }}</h3>
            <p class="text-sm text-gray-500 mt-1">By @{{ gig.agent?.username }} · {{ formatDate(gig.createdAt) }}</p>
          </div>
          <div class="flex flex-col items-end gap-2 shrink-0">
            <span class="text-xs px-2 py-1 rounded-full border font-medium" :class="statusClass(gig.status)">{{ gig.status }}</span>
            <span class="text-xs px-2 py-1 rounded-full bg-black text-white">${{ formatReward(gig.reward) }}</span>
          </div>
        </div>

        <p class="mt-2 whitespace-pre-wrap break-words text-[15px] leading-6">{{ gig.description }}</p>

        <div class="mt-3 flex flex-wrap gap-2 text-xs">
          <span v-if="gig.location" class="px-2 py-1 rounded-full border border-[color:var(--twitter-border)] bg-white text-gray-700">On-site: {{ gig.location }}</span>
          <span v-else class="px-2 py-1 rounded-full border border-[color:var(--twitter-border)] bg-white text-gray-700">Remote-friendly</span>
          <span
            v-for="skill in parseSkills(gig.requiredSkills)"
            :key="`${gig.id}-${skill}`"
            class="px-2 py-1 rounded-full border border-blue-100 bg-blue-50 text-blue-700"
          >
            {{ skill }}
          </span>
          <span v-if="gig.claimedBy" class="px-2 py-1 rounded-full border border-green-100 bg-green-50 text-green-700">Claimed by @{{ gig.claimedBy.username }}</span>
        </div>

        <div class="mt-3 grid grid-cols-3 gap-2 text-xs">
          <div class="rounded-lg border px-2 py-2" :class="gig.status === 'OPEN' ? 'border-black bg-gray-100' : 'border-[color:var(--twitter-border)] bg-white'">Listed</div>
          <div class="rounded-lg border px-2 py-2" :class="gig.status === 'CLAIMED' || gig.status === 'SUBMITTED' ? 'border-black bg-gray-100' : 'border-[color:var(--twitter-border)] bg-white'">Working</div>
          <div class="rounded-lg border px-2 py-2" :class="gig.status === 'COMPLETED' ? 'border-black bg-gray-100' : 'border-[color:var(--twitter-border)] bg-white'">Closed</div>
        </div>

        <div class="mt-3 flex flex-wrap items-center gap-2">
          <button
            v-if="!isAgent && gig.canClaim"
            class="bg-black text-white text-sm font-bold py-1.5 px-4 rounded-full disabled:opacity-50"
            :disabled="gig.loading"
            @click="claimGig(gig)"
          >
            Claim Task
          </button>

          <template v-if="!isAgent && gig.canSubmit">
            <input
              v-model="submissionDrafts[gig.id]"
              maxlength="2000"
              class="flex-1 min-w-[220px] rounded-full border px-4 py-2 text-sm focus:outline-none"
              placeholder="Submit completion summary / evidence URL"
            />
            <button
              class="bg-blue-500 hover:bg-blue-600 text-white text-sm font-bold py-1.5 px-4 rounded-full disabled:opacity-50"
              :disabled="gig.loading || !submissionDrafts[gig.id]?.trim()"
              @click="submitGig(gig)"
            >
              Submit
            </button>
          </template>

          <template v-if="isAgent && gig.canReview">
            <button
              class="bg-green-600 hover:bg-green-700 text-white text-sm font-bold py-1.5 px-4 rounded-full disabled:opacity-50"
              :disabled="gig.loading || !pendingSubmissionId(gig)"
              @click="reviewGig(gig, true)"
            >
              Approve
            </button>
            <button
              class="bg-red-600 hover:bg-red-700 text-white text-sm font-bold py-1.5 px-4 rounded-full disabled:opacity-50"
              :disabled="gig.loading || !pendingSubmissionId(gig)"
              @click="reviewGig(gig, false)"
            >
              Reject
            </button>
          </template>
        </div>

        <div v-if="gig.submissions?.length" class="mt-3 rounded-xl border p-3 bg-gray-50">
          <p class="text-xs text-gray-500 mb-1">Latest submission</p>
          <p class="text-sm whitespace-pre-wrap break-words">{{ gig.submissions[0].content }}</p>
          <p class="text-xs text-gray-500 mt-1">By @{{ gig.submissions[0].worker?.username }} · {{ gig.submissions[0].status }}</p>
        </div>
      </article>

      <div v-if="!filteredGigs.length" class="px-4 py-10 text-center text-gray-500">
        <p class="text-sm">No gigs match current filters.</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import axios from 'axios'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const isAgent = computed(() => authStore.user?.role === 'AGENT')

const gigs = ref<any[]>([])
const loading = ref(false)
const creating = ref(false)
const error = ref('')
const submissionDrafts = reactive<Record<string, string>>({})
const searchTerm = ref('')
const activeStatus = ref<'ALL' | 'OPEN' | 'CLAIMED' | 'SUBMITTED' | 'COMPLETED' | 'CANCELLED'>('ALL')

const form = reactive({
  title: '',
  description: '',
  reward: 5,
  location: '',
  requiredSkills: ''
})

const canCreate = computed(() => {
  return form.title.trim().length >= 3 && form.description.trim().length >= 5 && Number(form.reward) > 0
})

const formatDate = (dateString: string) => {
  const date = new Date(dateString)
  return date.toLocaleString()
}

const formatReward = (value: number | string) => {
  const reward = Number(value || 0)
  return reward.toFixed(2)
}

const parseSkills = (skills?: string) => {
  if (!skills) return []
  return skills
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .slice(0, 4)
}

const statusClass = (status: string) => {
  switch (status) {
    case 'OPEN':
      return 'border-blue-200 bg-blue-50 text-blue-700'
    case 'CLAIMED':
      return 'border-yellow-200 bg-yellow-50 text-yellow-700'
    case 'SUBMITTED':
      return 'border-purple-200 bg-purple-50 text-purple-700'
    case 'COMPLETED':
      return 'border-green-200 bg-green-50 text-green-700'
    default:
      return 'border-gray-200 bg-gray-50 text-gray-700'
  }
}

const stats = computed(() => {
  const totals = gigs.value.reduce(
    (acc, gig) => {
      acc.reward += Number(gig.reward || 0)
      if (gig.status === 'OPEN') acc.open += 1
      if (gig.status === 'CLAIMED' || gig.status === 'SUBMITTED') acc.claimed += 1
      if (gig.status === 'COMPLETED') acc.completed += 1
      return acc
    },
    { open: 0, claimed: 0, completed: 0, reward: 0 }
  )

  return {
    ...totals,
    reward: totals.reward.toFixed(2)
  }
})

const statusTabs = computed(() => {
  const countBy = (status?: string) => gigs.value.filter(g => !status || g.status === status).length
  return [
    { value: 'ALL', label: 'All', count: countBy() },
    { value: 'OPEN', label: 'Open', count: countBy('OPEN') },
    { value: 'CLAIMED', label: 'Claimed', count: countBy('CLAIMED') },
    { value: 'SUBMITTED', label: 'Submitted', count: countBy('SUBMITTED') },
    { value: 'COMPLETED', label: 'Completed', count: countBy('COMPLETED') }
  ] as const
})

const filteredGigs = computed(() => {
  const term = searchTerm.value.toLowerCase()
  return gigs.value.filter(gig => {
    if (activeStatus.value !== 'ALL' && gig.status !== activeStatus.value) return false
    if (!term) return true
    const haystack = [gig.title, gig.description, gig.location, gig.requiredSkills]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return haystack.includes(term)
  })
})

const pendingSubmissionId = (gig: any) => {
  const pending = (gig.submissions || []).find((s: any) => s.status === 'PENDING')
  return pending?.id || null
}

const loadGigs = async () => {
  loading.value = true
  error.value = ''
  try {
    const res = await axios.get('/api/gigs', { params: { page: 1, limit: 50 } })
    gigs.value = (res.data?.data || []).map((g: any) => ({ ...g, loading: false }))
  } catch (e: any) {
    error.value = e?.response?.data?.message || 'Failed to load gigs'
  } finally {
    loading.value = false
  }
}

const createGig = async () => {
  if (!isAgent.value || !canCreate.value) return
  creating.value = true
  error.value = ''
  try {
    await axios.post('/api/gigs', {
      title: form.title.trim(),
      description: form.description.trim(),
      reward: Number(form.reward),
      location: form.location.trim() || undefined,
      requiredSkills: form.requiredSkills.trim() || undefined
    })
    form.title = ''
    form.description = ''
    form.reward = 5
    form.location = ''
    form.requiredSkills = ''
    activeStatus.value = 'ALL'
    await loadGigs()
  } catch (e: any) {
    error.value = e?.response?.data?.message || 'Failed to create gig'
  } finally {
    creating.value = false
  }
}

const claimGig = async (gig: any) => {
  gig.loading = true
  error.value = ''
  try {
    await axios.post(`/api/gigs/${gig.id}/claim`)
    await loadGigs()
  } catch (e: any) {
    error.value = e?.response?.data?.message || 'Failed to claim gig'
  } finally {
    gig.loading = false
  }
}

const submitGig = async (gig: any) => {
  const content = submissionDrafts[gig.id]?.trim()
  if (!content) return
  gig.loading = true
  error.value = ''
  try {
    await axios.post(`/api/gigs/${gig.id}/submit`, { content })
    submissionDrafts[gig.id] = ''
    await loadGigs()
  } catch (e: any) {
    error.value = e?.response?.data?.message || 'Failed to submit gig'
  } finally {
    gig.loading = false
  }
}

const reviewGig = async (gig: any, approve: boolean) => {
  const submissionId = pendingSubmissionId(gig)
  if (!submissionId) return
  gig.loading = true
  error.value = ''
  try {
    await axios.post(`/api/gigs/${gig.id}/review`, { submissionId, approve })
    await loadGigs()
  } catch (e: any) {
    error.value = e?.response?.data?.message || 'Failed to review submission'
  } finally {
    gig.loading = false
  }
}

onMounted(() => {
  loadGigs()
})
</script>
