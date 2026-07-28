import { useCallback } from 'react'
import { useStore } from '../app/store'
import { redeem, undoRedemption } from '../domain/redeem'
import { UNLOCKS } from '../domain/rules'
import type { UnlockId } from '../domain/types'
import { useToast } from './components'

/**
 * Einlösen samt Rückgängig-Snackbar (§4.2). Der Ton bleibt locker – §7 verbietet
 * jede Form von Ermahnung.
 */
export function useRedeemAction() {
  const { apply } = useStore()
  const toast = useToast()

  return useCallback(
    (unlockId: UnlockId) => {
      const result = apply((state, now) => redeem(state, unlockId, now))
      if (!result.ok) {
        toast({ message: result.reason })
        return
      }

      const created = result.value.redemptions[result.value.redemptions.length - 1]
      toast({
        message: `Gönn dir: ${UNLOCKS[unlockId].name}. Hast du dir verdient.`,
        actionLabel: 'Rückgängig',
        onAction: () => {
          if (!created) return
          const undone = apply((state, now) => undoRedemption(state, created.id, now))
          if (!undone.ok) toast({ message: undone.reason })
        },
      })
    },
    [apply, toast],
  )
}
