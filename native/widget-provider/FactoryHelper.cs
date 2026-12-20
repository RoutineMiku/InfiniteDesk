/* ============================================================
   FactoryHelper.cs —— 进程外 COM 类工厂
   ------------------------------------------------------------
   小组件板激活提供程序时走的是标准 COM：
     CoCreateInstance(CLSID) → IClassFactory::CreateInstance → IWidgetProvider
   所以这里必须自己把类工厂注册到 COM（CoRegisterClassObject），
   并且用 MarshalInspectable 把托管对象包成 WinRT 对象暴露出去。

   这段按官方示例（Microsoft.WindowsAppSDK-Samples / CsConsoleWidgetProvider）
   的 FactoryHelper 写法实现，改动前先看官方文档：
   https://learn.microsoft.com/en-us/windows/apps/develop/widgets/implement-widget-provider-cs
   ============================================================ */
using System;
using System.Runtime.InteropServices;
using Microsoft.Windows.Widgets.Providers;
using WinRT;

namespace InfiniteDesk.WidgetProvider
{
    internal static class ComGuids
    {
        public const string IClassFactory = "00000001-0000-0000-C000-000000000046";
        public const string IUnknown = "00000000-0000-0000-C000-000000000046";
    }

    /// <summary>标准 COM IClassFactory 声明（进程外 COM 服务器必须实现它）</summary>
    [ComImport, ComVisible(false), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid(ComGuids.IClassFactory)]
    internal interface IClassFactory
    {
        [PreserveSig]
        int CreateInstance(IntPtr pUnkOuter, ref Guid riid, out IntPtr ppvObject);
        [PreserveSig]
        int LockServer(bool fLock);
    }

    /// <summary>
    /// 通用类工厂：把任意实现了 IWidgetProvider 的托管对象暴露成 COM 类实例。
    /// </summary>
    internal sealed class WidgetProviderFactory<T> : IClassFactory
        where T : IWidgetProvider, new()
    {
        // 固定 GUID：必须与 MSIX 清单里
        // <com:Class Id="..."> 和 <CreateInstance ClassId="..."> 完全一致。
        internal const string ClassFactoryGuidString = "6B3F8A21-9C4D-4E7A-B5F2-1D8E3C7A4B90";

        public int CreateInstance(IntPtr pUnkOuter, ref Guid riid, out IntPtr ppvObject)
        {
            ppvObject = IntPtr.Zero;

            if (pUnkOuter != IntPtr.Zero)
            {
                return CLASS_E_NOAGGREGATION;
            }

            if (riid != typeof(T).GUID
                && riid != typeof(IWidgetProvider).GUID
                && riid != Guid.Parse(ComGuids.IUnknown))
            {
                return E_NOINTERFACE;
            }

            IntPtr provider = IntPtr.Zero;
            try
            {
                provider = MarshalInspectable<IWidgetProvider>.FromManaged(new T());
                return Marshal.QueryInterface(provider, in riid, out ppvObject);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("CreateInstance failed: " + ex);
                return Marshal.GetHRForException(ex);
            }
            finally
            {
                if (provider != IntPtr.Zero)
                {
                    Marshal.Release(provider);
                }
            }
        }

        int IClassFactory.LockServer(bool fLock)
        {
            return 0;
        }

        private const int CLASS_E_NOAGGREGATION = -2147221232;
        private const int E_NOINTERFACE = -2147467262;
    }
}
