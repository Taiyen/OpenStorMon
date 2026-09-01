import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

interface ManagementStore {
  loadingData: boolean
  ldapUpdated: number
  setLoadingData: (loading: boolean) => void
  setLdapUpdated: (value: number | ((prev: number) => number)) => void
}

export const useManagementStore = create<ManagementStore>()(
  devtools(
    (set) => ({
      loadingData: false,
      ldapUpdated: 0,
      setLoadingData: (loading) => set({ loadingData: loading }),
      setLdapUpdated: (value) =>
        set((state) => ({
          ldapUpdated: typeof value === 'function' ? value(state.ldapUpdated) : value,
        })),
    }),
    {
      name: 'management-store',
    }
  )
)
