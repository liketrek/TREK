import { useState, useCallback } from 'react'

export function usePlaceSelection() {
  const [selectedPlaceId, _setSelectedPlaceId] = useState<number | null>(null)
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<number | null>(null)
  /**
   * Counts the traveller's picks, so picking the place that is already open
   * still reads as a new pick: the camera flies again instead of the setter
   * being swallowed as an unchanged value.
   */
  const [placePick, setPlacePick] = useState(0)

  const setSelectedPlaceId = useCallback((placeId: number | null) => {
    _setSelectedPlaceId(placeId)
    setSelectedAssignmentId(null)
  }, [])

  const selectAssignment = useCallback((assignmentId: number | null, placeId: number | null = null) => {
    setSelectedAssignmentId(assignmentId)
    _setSelectedPlaceId(placeId)
  }, [])

  /** A pick: select the place (or its day stop) and count it, so the map goes there again. */
  const pickPlace = useCallback((placeId: number, assignmentId: number | null = null) => {
    setSelectedAssignmentId(assignmentId)
    _setSelectedPlaceId(placeId)
    setPlacePick(pick => pick + 1)
  }, [])

  return { selectedPlaceId, selectedAssignmentId, placePick, setSelectedPlaceId, selectAssignment, pickPlace }
}
