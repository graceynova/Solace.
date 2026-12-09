import React, { useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface GoogleLoginViewProps {
	onContinueLocal: () => void;
}

export const GoogleLoginView: React.FC<GoogleLoginViewProps> = ({ onContinueLocal }) => {
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	const handleGoogleSignIn = async () => {
		setErrorMsg(null);
		if (!isSupabaseConfigured || !supabase) {
			setErrorMsg(
				'ยังไม่ได้ตั้งค่า Supabase ในไฟล์ .env — คุณสามารถกดเข้าใช้งานโหมดทดลองในเครื่องด้านล่างได้ทันทีครับ'
			);
			return;
		}

		setLoading(true);
		try {
			const { error } = await supabase.auth.signInWithOAuth({
				provider: 'google',
				options: {
					redirectTo: window.location.origin,
				},
			});
			if (error) {
				setErrorMsg(error.message);
			}
		} catch {
			setErrorMsg('เกิดข้อผิดพลาดระหว่างเชื่อมต่อ Google Sign-In');
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="min-h-screen bg-[#FAF8F2] text-slate-900 flex items-center justify-center p-4">
			<div className="w-full max-w-md rounded-3xl bg-white border border-slate-200/80 shadow-sm p-7 space-y-6">
				<div className="space-y-2 text-center">
					<div className="mx-auto h-12 w-12 rounded-2xl bg-slate-900 text-[#FAF8F2] flex items-center justify-center font-bold text-xl">
						G
					</div>
					<h1 className="text-2xl font-bold tracking-tight">Grace Finance</h1>
					<p className="text-sm text-slate-500">
						การเงินส่วนตัว & ธุรกิจ — ซิงก์ข้อมูลบนคลาวด์หรือทดลองใช้ในเครื่องได้ทันที
					</p>
				</div>

				{errorMsg && (
					<div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
						{errorMsg}
					</div>
				)}

				<div className="space-y-3">
					<button
						type="button"
						onClick={handleGoogleSignIn}
						disabled={loading}
						className="w-full rounded-2xl bg-slate-900 text-white py-3 px-4 text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition cursor-pointer"
					>
						{loading ? 'กำลังเชื่อมต่อ Google...' : 'เข้าสู่ระบบด้วย Google'}
					</button>

					<button
						type="button"
						onClick={onContinueLocal}
						className="w-full rounded-2xl bg-[#FAF8F2] text-slate-800 border border-slate-200 py-3 px-4 text-sm font-semibold hover:bg-slate-100 transition cursor-pointer"
					>
						เข้าใช้งานโหมดทดลองในเครื่อง (Local Mode)
					</button>
				</div>
			</div>
		</div>
	);
};
