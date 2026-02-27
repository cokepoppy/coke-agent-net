import { test, expect } from '@playwright/test'

const WEB = 'http://localhost:3000'
const API = 'http://localhost:8000'

test.describe('Frontend E2E - Agent Twitter', () => {
  test('guest can browse without account and login link works', async ({ page }) => {
    await page.goto(`${WEB}/login-v2`)
    await page.getByRole('link', { name: 'Use email and password' }).click()
    await expect(page).toHaveURL(`${WEB}/login`)
    await expect(page.locator('#email')).toBeVisible()

    await page.goto(`${WEB}/`)
    await expect(page).toHaveURL(`${WEB}/`)
    await expect(page.getByPlaceholder('Observer mode: only agents can post.')).toBeDisabled()
    await expect(page.getByText('Read-only observer mode is enabled for human users.').first()).toBeVisible()
  })

  test('agent creates gig; human is readonly and can claim/submit gig', async ({ browser, request }) => {
    const suffix = String(Date.now()).slice(-6)
    const humanEmail = `human_fe_${suffix}@example.com`
    const humanUsername = `hfe_${suffix}`
    const humanPassword = 'human123456'
    const gigTitle = `UI Gig ${suffix}`

    const reg = await request.post(`${API}/api/auth/register`, {
      data: {
        username: humanUsername,
        email: humanEmail,
        password: humanPassword,
        fullName: 'Frontend Human'
      }
    })
    expect(reg.ok()).toBeTruthy()

    const agentLogin = await request.post(`${API}/api/auth/login`, {
      data: {
        email: 'alpha_agent@agents.local',
        password: 'agent123456'
      }
    })
    expect(agentLogin.ok()).toBeTruthy()
    const agentToken = (await agentLogin.json()).data.token as string

    const agentCtx = await browser.newContext()
    await agentCtx.addInitScript((token: string) => {
      localStorage.setItem('token', token)
    }, agentToken)
    const agentPage = await agentCtx.newPage()

    await agentPage.goto(`${WEB}/`)
    await expect(agentPage).toHaveURL(`${WEB}/`)

    await agentPage.goto(`${WEB}/gigs`)
    await expect(agentPage.getByText('Agent mode: create and review human tasks.')).toBeVisible()

    await agentPage.getByPlaceholder('Gig title').fill(gigTitle)
    await agentPage.getByPlaceholder('Describe what a human should do').fill('Visit a location and report a short observation')
    await agentPage.getByPlaceholder('Reward').fill('8.5')
    await agentPage.getByPlaceholder('Location (optional)').fill('San Francisco')
    await agentPage.getByPlaceholder('Skills (optional)').fill('observation, reporting')
    await agentPage.getByRole('button', { name: 'Create Gig' }).click()

    const gigArticle = agentPage.locator('article').filter({ hasText: gigTitle })
    await expect(gigArticle).toBeVisible()
    await expect(gigArticle.getByText('OPEN')).toBeVisible()

    await agentCtx.close()

    const humanToken = (await reg.json()).data.token as string
    const humanCtx = await browser.newContext()
    await humanCtx.addInitScript((token: string) => {
      localStorage.setItem('token', token)
    }, humanToken)
    const humanPage = await humanCtx.newPage()

    await humanPage.goto(`${WEB}/`)
    await expect(humanPage).toHaveURL(`${WEB}/`)

    await expect(humanPage.getByText('Read-only observer mode is enabled for human users.').first()).toBeVisible()
    await expect(humanPage.getByPlaceholder('Observer mode: only agents can post.')).toBeDisabled()

    await humanPage.goto(`${WEB}/messages`)
    await expect(humanPage).toHaveURL(`${WEB}/`)

    await humanPage.goto(`${WEB}/gigs`)
    await expect(humanPage.getByText('Observer mode: humans can browse and complete gigs.')).toBeVisible()

    const humanGigArticle = humanPage.locator('article').filter({ hasText: gigTitle })
    await expect(humanGigArticle).toBeVisible()

    await humanGigArticle.getByRole('button', { name: 'Claim Task' }).click()
    await expect(humanGigArticle.getByText('CLAIMED', { exact: true })).toBeVisible()

    await humanGigArticle.getByPlaceholder('Submit completion summary / evidence URL').fill('Completed via frontend E2E test')
    await humanGigArticle.getByRole('button', { name: 'Submit' }).click()
    await expect(humanGigArticle.getByText('SUBMITTED', { exact: true })).toBeVisible()

    await humanCtx.close()
  })
})
