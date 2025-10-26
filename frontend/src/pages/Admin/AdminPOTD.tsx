import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api';
import { useAuth } from '../../contexts/AuthContext';
import { showError, showSuccess } from '../../utils/toast';

interface ProblemRow {
  _id: string;
  title: string;
  difficulty: string;
  tags?: string[];
}

const AdminPOTD: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [problems, setProblems] = useState<ProblemRow[]>([]);
  const [search, setSearch] = useState('');
  const [currentPotdTitle, setCurrentPotdTitle] = useState<string>('');
  const [settingId, setSettingId] = useState<string | null>(null);

  const token = useMemo(() => localStorage.getItem('token') || '', []);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        // fetch all problems (admin)
        const [allRes, potdRes] = await Promise.all([
          axios.get(`${API_URL}/problems/admin/all`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          axios.get(`${API_URL}/potd/today`).catch(() => null),
        ]);
        setProblems((allRes.data?.problems || []) as ProblemRow[]);
        if (potdRes?.data?.problem?.title) {
          setCurrentPotdTitle(potdRes.data.problem.title);
        } else {
          setCurrentPotdTitle('Not set');
        }
      } catch (e: any) {
        showError(e?.response?.data?.message || 'Failed to load problems');
      } finally {
        setLoading(false);
      }
    };
    if (user) load();
  }, [user, token]);

  const filtered = problems.filter(p => (p.title || '').toLowerCase().includes(search.toLowerCase()));

  const setAsPOTD = async (problemId: string) => {
    try {
      setSettingId(problemId);
      await axios.post(`${API_URL}/potd/set/${problemId}`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const selected = problems.find(p => p._id === problemId);
      setCurrentPotdTitle(selected?.title || '');
      showSuccess('Problem set as POTD for today');
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Failed to set POTD');
    } finally {
      setSettingId(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-6">Loading POTD admin...</div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      <h1 className="text-2xl font-bold mb-2">POTD Management</h1>
      <p className="text-sm text-gray-500 mb-6">Current POTD: <span className="font-semibold">{currentPotdTitle || 'Not set'}</span></p>

      <div className="flex items-center gap-3 mb-4">
        <input
          className="w-full md:w-96 px-3 py-2 border rounded-md"
          placeholder="Search problems..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr>
              <th className="px-4 py-3 text-left">Title</th>
              <th className="px-4 py-3 text-left">Difficulty</th>
              <th className="px-4 py-3 text-left">Tags</th>
              <th className="px-4 py-3 text-left">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {filtered.map(p => (
              <tr key={p._id}>
                <td className="px-4 py-3 font-medium">{p.title}</td>
                <td className="px-4 py-3">{p.difficulty}</td>
                <td className="px-4 py-3">
                  {(p.tags || []).slice(0, 3).join(', ')}{(p.tags?.length || 0) > 3 ? '…' : ''}
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => setAsPOTD(p._id)}
                    disabled={settingId === p._id}
                    className="px-3 py-1.5 rounded-md bg-yellow-500 hover:bg-yellow-600 text-white disabled:opacity-60"
                  >
                    {settingId === p._id ? 'Setting…' : 'Set as POTD'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default AdminPOTD;


