import { BasicResponseDTO } from "@dto/basicResponse.dto"
import { MailTestDTO } from "@dto/settings.dto"
import axios from "axios"
import { postApi, putApi } from "src/util/apiCalls"
import { SMTP_API_URL } from "../helpers/SMTPconstants"
import { Email, SMTPData, SMTPDataResponseDTO } from "../interface/SMTPtypes"

export const getSMTPInfoAPI = async () => {
  try {
    const response = await axios.get<SMTPDataResponseDTO>(SMTP_API_URL.GET)
    return response.data
  } catch (error) {
    console.error(error)
    throw error
  }
}
export const putSMTPInfoAPI = async (data: SMTPData) => {
  try {
    const response = await putApi<SMTPDataResponseDTO, SMTPData>(SMTP_API_URL.PUT_SETTINGS, data)
    return response.data
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const putSMTPemailAPI = async (data: Email) => {
  try {
    const response = await postApi<BasicResponseDTO, MailTestDTO>(SMTP_API_URL.PUT_EMAIL, data)
    return response.data
  } catch (error) {
    console.error(error)
    throw error
  }
}
