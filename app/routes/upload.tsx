import React, { useState } from 'react';
import Navbar from '~/components/Navbar';
import FileUploader from '~/components/FileUploader';
import { usePuterStore } from "~/lib/puter";
import { useNavigate } from "react-router";
import { generateUUID } from "~/lib/utlis";
import { prepareInstructions } from "../../constants";

const Upload = () => {
    const { auth, isLoading, fs, ai, kv } = usePuterStore();
    const navigate = useNavigate();
    const [isProcessing, setIsProcessing] = useState(false);
    const [statusText, setStatusText] = useState('');
    const [file, setFile] = useState<File | null>(null);

    const handleFileSelect = (file: File | null) => {
        setFile(file);
    };

    const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    const handleAnalyze = async ({
                                     companyName,
                                     jobTitle,
                                     jobDescription,
                                     file,
                                 }: {
        companyName: string;
        jobTitle: string;
        jobDescription: string;
        file: File;
    }) => {
        try {
            console.log('🚀 Starting analysis with:', { companyName, jobTitle, file: file.name });
            setIsProcessing(true);
            setStatusText('📤 Uploading file...');
            await delay(1000); // Show status for 1 second

            console.log('📤 Uploading file to Puter...');
            const uploadedFile = await fs.upload([file]);
            console.log('📤 Upload result:', uploadedFile);

            if (!uploadedFile) {
                console.error('❌ File upload failed');
                setStatusText('❌ Failed to upload resume');
                await delay(3000);
                setIsProcessing(false);
                return;
            }

            setStatusText('✅ File uploaded successfully');
            await delay(1000);

            let uploadedImage = null;

            // Try PDF to image conversion, but don't fail if it doesn't work
            if (typeof window !== 'undefined') {
                setStatusText('🖼️ Converting PDF to image...');
                await delay(500);

                try {
                    console.log('🖼️ Converting PDF to image...');
                    const { convertPdfToImage } = await import('../lib/pdf2img');
                    const imageFile = await convertPdfToImage(file);
                    console.log('🖼️ PDF conversion result:', imageFile);

                    if (imageFile.file) {
                        setStatusText('✅ PDF converted to image');
                        await delay(1000);

                        setStatusText('📤 Uploading image...');
                        await delay(500);

                        console.log('📤 Uploading image to Puter...');
                        uploadedImage = await fs.upload([imageFile.file]);
                        console.log('📤 Image upload result:', uploadedImage);

                        if (uploadedImage) {
                            setStatusText('✅ Image uploaded successfully');
                            await delay(1000);
                        } else {
                            console.warn('⚠️ Image upload failed, continuing without image');
                            setStatusText('⚠️ Image upload failed, continuing with PDF only');
                            await delay(1500);
                        }
                    } else {
                        console.warn('⚠️ PDF to image conversion failed, continuing without image');
                        setStatusText('⚠️ PDF conversion failed, continuing with PDF only');
                        await delay(1500);
                    }
                } catch (error) {
                    console.warn('⚠️ PDF conversion error:', error);
                    setStatusText('⚠️ PDF conversion not available, using PDF directly');
                    await delay(1500);
                }
            } else {
                console.warn('⚠️ Window object not available for PDF conversion');
                setStatusText('⚠️ PDF conversion not available, using PDF directly');
                await delay(1500);
            }

            setStatusText('💾 Preparing data...');
            await delay(500);

            const uuid = generateUUID();
            console.log('🆔 Generated UUID:', uuid);

            const data = {
                id: uuid,
                resumePath: uploadedFile.path,
                imagePath: uploadedImage?.path ?? '',
                companyName,
                jobTitle,
                jobDescription,
                feedback: '',
            };


            console.log('💾 Saving initial data to KV store:', data);
            await kv.set(`resume:${uuid}`, JSON.stringify(data));

            setStatusText('✅ Data prepared and saved');
            await delay(1000);

            setStatusText('🤖 Analyzing your resume with AI...');
            setStatusText('🤖 This may take a few moments...');
            await delay(1000);

            console.log('🤖 Calling AI feedback with:', {
                path: uploadedFile.path,
                instructions: prepareInstructions({ jobTitle, jobDescription })
            });

            const feedback = await ai.feedback(
                uploadedFile.path,
                prepareInstructions({ jobTitle, jobDescription })
            );

            console.log('🤖 AI feedback response:', feedback);

            if (!feedback) {
                console.error('❌ AI feedback returned null/undefined');
                setStatusText('❌ Failed to analyze resume - AI service unavailable');
                await delay(3000);
                setIsProcessing(false);
                return;
            }

            setStatusText('📝 Processing AI feedback...');
            await delay(1000);

            let feedbackText = '';
            if (typeof feedback.message?.content === 'string') {
                feedbackText = feedback.message.content;
            } else if (Array.isArray(feedback.message?.content)) {
                feedbackText = feedback.message.content[0]?.text || '';
            }

            console.log('📝 Extracted feedback text:', feedbackText);

            if (!feedbackText) {
                console.error('❌ No feedback text extracted');
                setStatusText('❌ No feedback received from AI');
                await delay(3000);
                setIsProcessing(false);
                return;
            }

            try {
                console.log('🔄 Parsing JSON feedback...');
                data.feedback = JSON.parse(feedbackText);
                console.log('✅ Parsed feedback:', data.feedback);
                setStatusText('✅ Feedback parsed successfully');
            } catch (err) {
                console.error('❌ Failed to parse feedback JSON:', err);
                console.log('Raw feedback text:', feedbackText);
                // Store as raw text if JSON parsing fails
                data.feedback = feedbackText;
                setStatusText('⚠️ Feedback received (raw format)');
            }

            await delay(1000);

            // Update the stored data with parsed feedback
            setStatusText('💾 Saving analysis results...');
            console.log('💾 Updating KV store with feedback:', data);
            await kv.set(`resume:${uuid}`, JSON.stringify(data));
            await delay(1000);

            setStatusText('🎉 Analysis complete! Redirecting...');
            await delay(2000); // Give user time to see completion message

            console.log('🎉 Analysis complete, navigating to results...');
            setIsProcessing(false);

            // Navigate to results page or handle success
            navigate(`/results/${uuid}`);

        } catch (error) {
            console.error('💥 Unexpected error in handleAnalyze:', error);
            setStatusText(`❌ Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
            await delay(5000); // Show error for 5 seconds
            setIsProcessing(false);
        }
    };

    const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        console.log('📋 Form submitted');

        const form = e.currentTarget;
        const formData = new FormData(form);
        const companyName = formData.get('company-name') as string;
        const jobTitle = formData.get('job-title') as string;
        const jobDescription = formData.get('job-description') as string;

        console.log('📋 Form data:', { companyName, jobTitle, jobDescription, file: file?.name });

        // Validation
        if (!companyName?.trim()) {
            setStatusText('❌ Please enter company name');
            return;
        }

        if (!jobTitle?.trim()) {
            setStatusText('❌ Please enter job title');
            return;
        }

        if (!jobDescription?.trim()) {
            setStatusText('❌ Please enter job description');
            return;
        }

        if (!file) {
            setStatusText('❌ Please select a file');
            return;
        }

        console.log('✅ Validation passed, starting analysis...');
        handleAnalyze({ companyName, jobTitle, jobDescription, file });
    };

    return (
        <main className="bg-[url('images/bg-main.svg')] bg-cover">
            <Navbar />
            <section className="main-section">
                <div className="page-heading py-16">
                    <h1>Smart feedback for your dream job</h1>
                    {
                        isProcessing ? (
                            <>
                                <h2>{statusText}</h2>
                                <img src="/images/resume-scan.gif" className="w-full" alt="Loader img" />
                            </>
                        ) : (
                            <h2>Drop your resume for an ATS score and improvement tips</h2>
                        )
                    }

                    {!isProcessing && (
                        <form id="upload-form" onSubmit={handleSubmit} className="flex flex-col gap-4 mt-8">
                            <div className="form-div">
                                <label htmlFor="company-name">Company Name</label>
                                <input type="text" id="company-name" name="company-name" placeholder="Company Name" />
                            </div>

                            <div className="form-div">
                                <label htmlFor="job-title">Job Title</label>
                                <input type="text" id="job-title" name="job-title" placeholder="Job Title" />
                            </div>

                            <div className="form-div">
                                <label htmlFor="job-description">Job Description</label>
                                <textarea rows={5} id="job-description" name="job-description" placeholder="Job Description" />
                            </div>

                            <div className="form-div">
                                <label htmlFor="uploader">Upload Resume</label>
                                <FileUploader onFileSelect={handleFileSelect} />
                            </div>

                            <button className="primary-button" type="submit">
                                Analyze Resume
                            </button>
                        </form>
                    )}
                </div>
            </section>
        </main>
    );
};

export default Upload;