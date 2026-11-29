import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'

import { authOptions } from '@server/auth/authOptions'
import { loadCabinetRating } from '@app/cabinet/_lib/ratingServerData'
import RatingPageClient from '@components/cabinet/app-router/RatingPageClient'

export const metadata = { title: 'ActQuest — Рейтинг команд' }
export const dynamic = 'force-dynamic'

export default async function CabinetTeamsRatingPage({ searchParams }) {
  const session = await getServerSession(authOptions)

  if (!session?.user) {
    redirect(
      `/cabinet/login?callbackUrl=${encodeURIComponent('/cabinet/rating/teams')}`,
    )
  }

  const resolvedSearchParams = await searchParams
  const data = await loadCabinetRating({
    session,
    type: 'teams',
    requestedLocation: resolvedSearchParams?.location,
    seasonId: resolvedSearchParams?.season,
  })

  return (
    <RatingPageClient
      type="teams"
      top={data.top}
      personal={data.personal}
      cityName={data.cityName}
      location={data.location}
      locationOptions={data.locationOptions}
      locationOverride={data.locationOverride}
      seasons={data.seasons}
      selectedSeasonId={data.selectedSeasonId}
    />
  )
}
