import { createContext, useContext } from 'react'

/** { user, setUser, overview, refresh } for the logged-in part of the app. */
export const AppContext = createContext(null)
export const useApp = () => useContext(AppContext)
