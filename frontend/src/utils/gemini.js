import axios from 'axios';
import { API_URL } from '../config/api';

export const askGemini = async (message) => {
  try {
    const response = await axios.post(`${API_URL}/gemini`, {
      prompt: message,
    });

    return response.data?.reply || '🤖 No response from Gemini.';
  } catch (error) {
    console.error('Gemini API Error:', error);
    return '❌ Failed to get a response from Gemini.';
  }
};
